// Login de um usuário só (você), definido nas variáveis da Shard.
// Entra com nome de usuário OU e-mail + senha. Sessão em cookie assinado (HttpOnly).
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { q, pool } from "./db.js";
import { confereHash } from "./senha.js";
import { criarDuasEtapas, lerModo } from "./duasEtapas.js";

const USUARIO = (process.env.ADMIN_USUARIO || "").trim().toLowerCase();
const EMAIL = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const SENHA_HASH = (process.env.ADMIN_SENHA_HASH || "").trim(); // formato scrypt:<sal>:<hash>
const SEGREDO = process.env.SESSION_SECRET || "";
const DURACAO_MS = 30 * 24 * 3600 * 1000; // 30 dias
export const COOKIE = "precos_sessao";
export const COOKIE_ETAPA = "precos_etapa";
// O app tem um usuário só (o Admin Master). Duas etapas com Google Authenticator: docs/projetos/duas-etapas.md.
export const ID_ADMIN = "admin";
export const de = criarDuasEtapas({ prefixo: "precos_", segredoApp: SEGREDO || "x".repeat(16), emissor: "Preços EFCsys", modo: lerModo(process.env.DUAS_ETAPAS) });
export const contaAdmin = () => USUARIO || EMAIL;
/** Senha certa: precisa do código do autenticador (ou de cadastrar o celular)? null = entra direto. */
export async function etapaNecessaria() {
  const cad = await de.cadastrado(pool, ID_ADMIN);
  return de.cobrado(true, cad) ? (cad ? "codigo" : "cadastrar") : null;
}

export function configuracaoOk() {
  const faltando = [];
  if (!USUARIO && !EMAIL) faltando.push("ADMIN_USUARIO ou ADMIN_EMAIL");
  if (!SENHA_HASH.startsWith("scrypt:")) faltando.push("ADMIN_SENHA_HASH");
  if (SEGREDO.length < 32) faltando.push("SESSION_SECRET (32+ caracteres)");
  return faltando;
}

// Senha que vale: a criada pelo código de e-mail (precos_admin), enquanto o ADMIN_SENHA_HASH da Shard for o mesmo da troca.
// Trocar o hash na Shard (caminho do Admin Master) faz o env voltar a valer.
export async function adminAtual() {
  const r = (await q("SELECT senha_hash, base_env_hash, sessao_versao FROM precos_admin WHERE id = 1")).rows[0];
  const doBanco = r?.senha_hash && r.base_env_hash === SENHA_HASH;
  return { hash: doBanco ? r.senha_hash : SENHA_HASH, versao: r?.sessao_versao || 0 };
}
export const ENV_HASH = SENHA_HASH;
export const confereLogin = (login) => {
  const l = String(login || "").trim().toLowerCase();
  return Boolean(l) && (l === USUARIO || l === EMAIL);
};

const assinar = (txt) => createHmac("sha256", SEGREDO).update(txt).digest("base64url");

/** duasEtapas: a sessão nasceu depois do código do autenticador. */
export async function criarSessao(duasEtapas = false) {
  const { versao } = await adminAtual();
  const corpo = Buffer.from(JSON.stringify({ u: USUARIO || EMAIL, v: versao, exp: Date.now() + DURACAO_MS, ...(duasEtapas ? { d: 1 } : {}) })).toString("base64url");
  return `${corpo}.${assinar(corpo)}`;
}

// Lê e confere a assinatura do cookie. Devolve { id, exp } ou null. O id (hash do corpo) é o que "Sair" encerra.
function lerCookie(req) {
  const cookie = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!cookie) return null;
  const [corpo, assinatura] = cookie.slice(COOKIE.length + 1).split(".");
  if (!corpo || !assinatura) return null;
  const esperado = Buffer.from(assinar(corpo));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;
  try {
    const dados = JSON.parse(Buffer.from(corpo, "base64url").toString());
    const exp = Number(dados.exp);
    if (!(exp > Date.now())) return null;
    // Cookie de antes da v1.4 não tem "v": vale como versão 0 (ninguém é deslogado ao publicar).
    return { id: createHash("sha256").update(corpo).digest("hex"), exp, v: Number(dados.v) || 0, d: dados.d === 1 };
  } catch {
    return null;
  }
}

export async function sessaoValida(req) {
  const s = lerCookie(req);
  if (!s) return false;
  // Trocar a senha pelo código soma 1 em sessao_versao e derruba as sessões de todos os aparelhos.
  const { rows } = await q(
    `SELECT EXISTS (SELECT 1 FROM precos_sessoes_encerradas WHERE id = $1) AS encerrada, COALESCE((SELECT sessao_versao FROM precos_admin WHERE id = 1), 0) AS versao,
            EXISTS (SELECT 1 FROM precos_duas_etapas WHERE user_id = $2 AND ativo_em IS NOT NULL) AS cadastrado`,
    [s.id, ID_ADMIN],
  );
  // sessão sem a segunda etapa não vale quando o código é cobrado (cadastrado, ou modo obrigatoria)
  return !rows[0].encerrada && rows[0].versao === s.v && (s.d || !de.cobrado(true, rows[0].cadastrado));
}

/** Sair: a sessão deste aparelho deixa de valer no servidor, mesmo que alguém guarde o cookie. */
export async function encerrarSessao(req) {
  const s = lerCookie(req);
  if (!s) return;
  await q("INSERT INTO precos_sessoes_encerradas (id, expira_em) VALUES ($1, to_timestamp($2 / 1000.0)) ON CONFLICT (id) DO NOTHING", [s.id, s.exp]);
  await q("DELETE FROM precos_sessoes_encerradas WHERE expira_em < now()");
}

export function cookieSessao(req, valor, maxAgeSeg, nome = COOKIE) {
  const https = req.headers["x-forwarded-proto"] === "https" || process.env.NODE_ENV === "production";
  return `${nome}=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeg}${https ? "; Secure" : ""}`;
}
export const valorCookie = (req, nome) => (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(nome + "="))?.slice(nome.length + 1);

/** Confere a senha de quem já está logado (Perfil > duas etapas), com o mesmo limite do login. */
export async function conferirSenha(ip, senha) {
  const chaves = [`ip:${ip}`, "conta"];
  const { rows } = await q("SELECT 1 FROM precos_login_tentativas WHERE chave = ANY($1) AND bloqueado_ate > now() LIMIT 1", [chaves]);
  if (rows.length) return { ok: false, erro: "Muitas tentativas. Tente de novo em alguns minutos." };
  if (confereHash(String(senha ?? ""), (await adminAtual()).hash)) return { ok: true };
  await registrarErro(chaves[0], LIMITES.ip);
  await registrarErro(chaves[1], LIMITES.conta);
  return { ok: false, erro: "Senha incorreta." };
}

// Limite de tentativas: 5 erros seguidos bloqueiam por 15 minutos (por IP).
// Limite de tentativas: 5 erros pela mesma origem ou 10 no total (o app tem um só usuário) travam por 15 minutos.
// A trava geral vale mesmo se alguém trocar de origem ou de cabeçalho a cada tentativa.
const LIMITES = { ip: 5, conta: 10 };
async function registrarErro(chave, limite) {
  await q(
    `INSERT INTO precos_login_tentativas (chave, tentativas) VALUES ($1, 1)
     ON CONFLICT (chave) DO UPDATE SET
       tentativas = CASE WHEN precos_login_tentativas.bloqueado_ate < now() THEN 1 ELSE precos_login_tentativas.tentativas + 1 END,
       bloqueado_ate = CASE WHEN (CASE WHEN precos_login_tentativas.bloqueado_ate < now() THEN 1 ELSE precos_login_tentativas.tentativas + 1 END) >= $2
                            THEN now() + interval '15 minutes' ELSE NULL END`,
    [chave, limite],
  );
}

export async function tentarLogin(ip, login, senha) {
  const chaves = [`ip:${ip}`, "conta"];
  const { rows } = await q("SELECT 1 FROM precos_login_tentativas WHERE chave = ANY($1) AND bloqueado_ate > now() LIMIT 1", [chaves]);
  if (rows.length) return { ok: false, erro: "Muitas tentativas. Tente de novo em alguns minutos." };

  const ok = confereLogin(login) && confereHash(senha, (await adminAtual()).hash);
  if (ok) {
    await q("DELETE FROM precos_login_tentativas WHERE chave = ANY($1)", [chaves]);
    return { ok: true };
  }
  await registrarErro(chaves[0], LIMITES.ip);
  await registrarErro(chaves[1], LIMITES.conta);
  return { ok: false, erro: "Usuário ou senha incorretos." };
}
