// Login de um usuário só (você), definido nas variáveis da Shard.
// Entra com nome de usuário OU e-mail + senha. Sessão em cookie assinado (HttpOnly).
import { createHmac, timingSafeEqual } from "node:crypto";
import { q } from "./db.js";
import { confereHash } from "./senha.js";

const USUARIO = (process.env.ADMIN_USUARIO || "").trim().toLowerCase();
const EMAIL = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const SENHA_HASH = (process.env.ADMIN_SENHA_HASH || "").trim(); // formato scrypt:<sal>:<hash>
const SEGREDO = process.env.SESSION_SECRET || "";
const DURACAO_MS = 30 * 24 * 3600 * 1000; // 30 dias
export const COOKIE = "precos_sessao";

export function configuracaoOk() {
  const faltando = [];
  if (!USUARIO && !EMAIL) faltando.push("ADMIN_USUARIO ou ADMIN_EMAIL");
  if (!SENHA_HASH.startsWith("scrypt:")) faltando.push("ADMIN_SENHA_HASH");
  if (SEGREDO.length < 32) faltando.push("SESSION_SECRET (32+ caracteres)");
  return faltando;
}

function senhaConfere(senha) {
  return confereHash(senha, SENHA_HASH);
}

const assinar = (txt) => createHmac("sha256", SEGREDO).update(txt).digest("base64url");

export function criarSessao() {
  const corpo = Buffer.from(JSON.stringify({ u: USUARIO || EMAIL, exp: Date.now() + DURACAO_MS })).toString("base64url");
  return `${corpo}.${assinar(corpo)}`;
}

export function sessaoValida(req) {
  const cookie = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!cookie) return false;
  const [corpo, assinatura] = cookie.slice(COOKIE.length + 1).split(".");
  if (!corpo || !assinatura) return false;
  const esperado = Buffer.from(assinar(corpo));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(corpo, "base64url").toString());
    return Number(exp) > Date.now();
  } catch {
    return false;
  }
}

export function cookieSessao(req, valor, maxAgeSeg) {
  const https = req.headers["x-forwarded-proto"] === "https" || process.env.NODE_ENV === "production";
  return `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeg}${https ? "; Secure" : ""}`;
}

// Limite de tentativas: 5 erros seguidos bloqueiam por 15 minutos (por IP).
export async function tentarLogin(ip, login, senha) {
  const chave = `ip:${ip}`;
  const { rows } = await q("SELECT tentativas, bloqueado_ate FROM precos_login_tentativas WHERE chave = $1", [chave]);
  const bloqueio = rows[0]?.bloqueado_ate;
  if (bloqueio && new Date(bloqueio) > new Date()) return { ok: false, erro: "Muitas tentativas. Tente de novo em alguns minutos." };

  const l = String(login || "").trim().toLowerCase();
  const ok = Boolean(l) && (l === USUARIO || l === EMAIL) && senhaConfere(senha);
  if (ok) {
    await q("DELETE FROM precos_login_tentativas WHERE chave = $1", [chave]);
    return { ok: true };
  }
  await q(
    `INSERT INTO precos_login_tentativas (chave, tentativas) VALUES ($1, 1)
     ON CONFLICT (chave) DO UPDATE SET
       tentativas = CASE WHEN precos_login_tentativas.bloqueado_ate < now() THEN 1 ELSE precos_login_tentativas.tentativas + 1 END,
       bloqueado_ate = CASE WHEN (CASE WHEN precos_login_tentativas.bloqueado_ate < now() THEN 1 ELSE precos_login_tentativas.tentativas + 1 END) >= 5
                            THEN now() + interval '15 minutes' ELSE NULL END`,
    [chave],
  );
  return { ok: false, erro: "Usuário ou senha incorretos." };
}
