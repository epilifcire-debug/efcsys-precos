// Login de um usuário só (você), definido nas variáveis da Shard.
// Entra com nome de usuário OU e-mail + senha. Sessão em cookie assinado (HttpOnly).
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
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
    const exp = Number(JSON.parse(Buffer.from(corpo, "base64url").toString()).exp);
    if (!(exp > Date.now())) return null;
    return { id: createHash("sha256").update(corpo).digest("hex"), exp };
  } catch {
    return null;
  }
}

export async function sessaoValida(req) {
  const s = lerCookie(req);
  if (!s) return false;
  const { rowCount } = await q("SELECT 1 FROM precos_sessoes_encerradas WHERE id = $1", [s.id]);
  return rowCount === 0;
}

/** Sair: a sessão deste aparelho deixa de valer no servidor, mesmo que alguém guarde o cookie. */
export async function encerrarSessao(req) {
  const s = lerCookie(req);
  if (!s) return;
  await q("INSERT INTO precos_sessoes_encerradas (id, expira_em) VALUES ($1, to_timestamp($2 / 1000.0)) ON CONFLICT (id) DO NOTHING", [s.id, s.exp]);
  await q("DELETE FROM precos_sessoes_encerradas WHERE expira_em < now()");
}

export function cookieSessao(req, valor, maxAgeSeg) {
  const https = req.headers["x-forwarded-proto"] === "https" || process.env.NODE_ENV === "production";
  return `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeg}${https ? "; Secure" : ""}`;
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

  const l = String(login || "").trim().toLowerCase();
  const ok = Boolean(l) && (l === USUARIO || l === EMAIL) && senhaConfere(senha);
  if (ok) {
    await q("DELETE FROM precos_login_tentativas WHERE chave = ANY($1)", [chaves]);
    return { ok: true };
  }
  await registrarErro(chaves[0], LIMITES.ip);
  await registrarErro(chaves[1], LIMITES.conta);
  return { ok: false, erro: "Usuário ou senha incorretos." };
}
