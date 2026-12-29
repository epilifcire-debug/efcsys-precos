// Recuperar senha por código de 6 números (padrão EFCsys, skill recuperar-senha).
// O app não tem bot de WhatsApp: o código vai para o ADMIN_EMAIL por SMTP. No banco fica só o HMAC.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";
import { pool, q } from "./db.js";
import { confereLogin, ENV_HASH } from "./auth.js";
import { gerarHash } from "./senha.js";

const SEGREDO = process.env.SESSION_SECRET || "";
const EMAIL = (process.env.ADMIN_EMAIL || "").trim();
const VALIDADE_MIN = 10, MAX_ERROS = 5, POR_HORA_CONTA = 3, POR_HORA_IP = 10;
export const SENHA_MIN = 8;

const hmac = (codigo) => createHmac("sha256", SEGREDO).update(`precos-admin:${codigo}`).digest("hex");
const igual = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const so6 = (c) => /^\d{6}$/.test(String(c || ""));

let transporte;
function smtp() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USUARIO, SMTP_SENHA } = process.env;
  if (!SMTP_HOST || !SMTP_USUARIO || !SMTP_SENHA || !EMAIL) return null;
  const porta = Number(SMTP_PORT) || 587;
  // Timeouts curtos: servidor de e-mail parado não pode travar o app.
  return (transporte ||= nodemailer.createTransport({
    host: SMTP_HOST, port: porta, secure: porta === 465, auth: { user: SMTP_USUARIO, pass: SMTP_SENHA },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 10_000,
  }));
}

function emailCodigo(codigo) {
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#0B0F14;padding:24px 12px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#E8EEF5">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:420px;background:#121821;border:1px solid #243041;border-radius:16px" cellpadding="0" cellspacing="0"><tr><td style="padding:28px 24px;text-align:center">
    <p style="margin:0;color:#06B6D4;font-weight:700;font-size:15px;letter-spacing:.02em">Preços · EFCsys</p>
    <h1 style="font-size:19px;margin:14px 0 6px">Seu código para criar a senha nova</h1>
    <p style="margin:0 0 18px;color:#8B98A9;font-size:14px">Digite no app. Vale ${VALIDADE_MIN} minutos.</p>
    <p style="margin:0 auto 18px;display:inline-block;background:#18202B;border:1px solid #06B6D4;border-radius:12px;padding:14px 20px;font-size:32px;font-weight:700;letter-spacing:.3em;color:#E8EEF5;font-variant-numeric:tabular-nums">${codigo}</p>
    <p style="margin:0;color:#8B98A9;font-size:13px">Não passe este código para ninguém. Se não foi você que pediu, ignore este e-mail.</p>
    <p style="margin:22px 0 0;font-size:12px"><a href="https://www.efcsys.com" style="color:#8B98A9;text-decoration:none">by: efcsys</a></p>
  </td></tr></table></td></tr></table></body></html>`;
  const text = `Preços · EFCsys\n\nSeu código é ${codigo}\nVale ${VALIDADE_MIN} minutos. Não passe para ninguém.\nSe não foi você que pediu, ignore este e-mail.\n\nby: efcsys · https://www.efcsys.com`;
  return { subject: `Seu código do Preços EFCsys: ${codigo}`, html, text };
}

/** Pede o código. Responde sempre igual (quem chama não sabe se o login bateu nem se o e-mail saiu). */
export async function pedirCodigo(ip, login) {
  await q("DELETE FROM precos_codigo_pedidos_ip WHERE criado_em < now() - interval '1 hour'");
  const porIp = Number((await q("SELECT count(*) FROM precos_codigo_pedidos_ip WHERE ip = $1", [ip])).rows[0].count);
  await q("INSERT INTO precos_codigo_pedidos_ip (ip) VALUES ($1)", [ip]);
  if (porIp >= POR_HORA_IP || !confereLogin(login)) return;

  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    await cli.query("SELECT pg_advisory_xact_lock(7311)"); // dois pedidos juntos não deixam dois códigos valendo
    const naHora = Number((await cli.query("SELECT count(*) FROM precos_codigos_senha WHERE criado_em > now() - interval '1 hour'")).rows[0].count);
    if (naHora >= POR_HORA_CONTA) { await cli.query("ROLLBACK"); return; }
    await cli.query("UPDATE precos_codigos_senha SET usado = true WHERE NOT usado");
    await cli.query(`INSERT INTO precos_codigos_senha (codigo_hash, expira_em) VALUES ($1, now() + interval '${VALIDADE_MIN} minutes')`, [hmac(codigo)]);
    await cli.query("COMMIT");
  } catch (e) { await cli.query("ROLLBACK").catch(() => {}); throw e; } finally { cli.release(); }

  const t = smtp();
  if (!t) return console.warn("Código de senha gerado, mas o e-mail não está configurado (SMTP_* / ADMIN_EMAIL).");
  const remetente = process.env.EMAIL_REMETENTE || `Preços EFCsys <${process.env.SMTP_USUARIO}>`;
  // Sem esperar: a resposta não pode demorar mais quando o login bate.
  t.sendMail({ from: remetente, to: EMAIL, ...emailCodigo(codigo) })
    .then(() => console.log("E-mail do código de senha enviado."))
    .catch((e) => console.error("Falha ao enviar o e-mail do código:", e.message));
}

// Gasta uma tentativa antes de comparar (vale mesmo com várias chamadas ao mesmo tempo). Devolve o id ou um erro.
async function conferir(db, codigo) {
  if (!so6(codigo)) return { erro: "Digite os 6 números." };
  const r = (await db.query(
    `UPDATE precos_codigos_senha SET tentativas = tentativas + 1
      WHERE id = (SELECT max(id) FROM precos_codigos_senha) AND NOT usado AND expira_em > now() AND tentativas < $1
      RETURNING id, codigo_hash, tentativas`, [MAX_ERROS],
  )).rows[0];
  if (!r) return { erro: "Este código venceu ou foi bloqueado. Peça um novo." };
  if (!igual(r.codigo_hash, hmac(codigo))) {
    return { erro: r.tentativas >= MAX_ERROS ? "Código errado 5 vezes. Peça um novo." : "Código incorreto. Confira e digite de novo." };
  }
  await db.query("UPDATE precos_codigos_senha SET tentativas = tentativas - 1 WHERE id = $1", [r.id]); // acerto não conta como erro
  return { id: r.id };
}

/** Confere sem gastar o código (para a animação de acerto/erro). */
export async function verificarCodigo(codigo) {
  const r = await conferir(pool, codigo);
  return r.erro ? { ok: false, erro: r.erro } : { ok: true };
}

/** Confere de novo, grava a senha nova, gasta o código e derruba as sessões antigas. */
export async function confirmarCodigo(codigo, senha) {
  senha = String(senha || "");
  if (senha.length < SENHA_MIN || senha.length > 200) return { ok: false, erro: `A senha precisa ter de ${SENHA_MIN} a 200 caracteres.` };
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    const r = await conferir(cli, codigo);
    if (r.erro) { await cli.query("COMMIT"); return { ok: false, erro: r.erro }; } // a tentativa gasta fica gravada
    await cli.query("UPDATE precos_codigos_senha SET usado = true WHERE id = $1", [r.id]);
    await cli.query(
      `INSERT INTO precos_admin (id, senha_hash, base_env_hash, sessao_versao) VALUES (1, $1, $2, 1)
       ON CONFLICT (id) DO UPDATE SET senha_hash = $1, base_env_hash = $2, sessao_versao = precos_admin.sessao_versao + 1, atualizado_em = now()`,
      [gerarHash(senha), ENV_HASH],
    );
    await cli.query("DELETE FROM precos_etapas_pendentes"); // etapas abertas com a senha antiga deixam de valer
    await cli.query("COMMIT");
    return { ok: true };
  } catch (e) { await cli.query("ROLLBACK").catch(() => {}); throw e; } finally { cli.release(); }
}
