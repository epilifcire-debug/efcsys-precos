// Preços · EFCsys — servidor (Node, sem framework).
// Serve o app (public/), login e a API de preços, clientes e contratos (Postgres).
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { pool, q, migrar } from "./src/db.js";
import { PADRAO } from "./src/padrao.js";
import { configuracaoOk, criarSessao, sessaoValida, encerrarSessao, cookieSessao, tentarLogin, de, ID_ADMIN, COOKIE_ETAPA, etapaNecessaria, valorCookie, conferirSenha, contaAdmin } from "./src/auth.js";
import { ErroDuasEtapas, ENTRE_DE_NOVO, ERRADO } from "./src/duasEtapas.js";
import { gerarPdf } from "./src/contrato.js";
import { pedirCodigo, verificarCodigo, confirmarCodigo } from "./src/codigo.js";

const VERSAO = "1.6.1";
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "public");
const PORTA = Number(process.env.PORT) || 80;
const MAX_JSON = 1_000_000; // 1 MB
const MAX_PDF = 15_000_000; // 15 MB

const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};
// CSP do efcsys-skills (backend/modelo/http.mjs). Entra como Report-Only: só avisa no console; passa a valer numa versão seguinte.
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "font-src 'self' data:", "connect-src 'self'", "worker-src 'self' blob:", "object-src 'none'",
  "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");
const SEGURANCA = {
  "Content-Security-Policy-Report-Only": CSP,
  "Strict-Transport-Security": "max-age=31536000", // sem includeSubDomains: o domínio é dividido entre os apps
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

const faltando = configuracaoOk();
if (faltando.length) {
  console.error(`Faltam variáveis de ambiente: ${faltando.join(", ")}. Veja o .env.example.`);
  process.exit(1);
}

/* ---------------- utilitários ---------------- */
function json(res, status, dados, extra = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SEGURANCA, ...extra });
  res.end(JSON.stringify(dados));
}
function lerCorpo(req, limite) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let tamanho = 0;
    req.on("data", (b) => {
      tamanho += b.length;
      if (tamanho > limite) { reject(Object.assign(new Error("Arquivo grande demais."), { status: 413 })); req.destroy(); return; }
      partes.push(b);
    });
    req.on("end", () => resolve(Buffer.concat(partes)));
    req.on("error", reject);
  });
}
async function lerJson(req) {
  const corpo = await lerCorpo(req, MAX_JSON);
  try { return JSON.parse(corpo.toString() || "{}"); } catch { throw Object.assign(new Error("JSON inválido."), { status: 400 }); }
}
// Origem para o limite de login: a cadeia inteira do X-Forwarded-For (o 1º item o cliente pode inventar).
const ip = (req) => (String(req.headers["x-forwarded-for"] || "").replace(/\s+/g, "") || String(req.socket.remoteAddress || "?")).slice(0, 200);
const txt = (v, max = 2000) => String(v ?? "").trim().slice(0, max);
const n = (v) => { const x = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : 0; };
const nomeArquivo = (s) => String(s || "contrato").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "contrato";

/* ---------------- duas etapas (Google Authenticator) ---------------- */
async function tx(fn) {
  const c = await pool.connect();
  try { await c.query("BEGIN"); const r = await fn(c); await c.query("COMMIT"); return r; }
  catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; }
  finally { c.release(); }
}
const SESSAO_SEG = 30 * 24 * 3600;
/** Senha certa (login ou senha nova pelo código): abre a etapa do autenticador ou já entra. */
async function depoisDaSenha(req, res, aceitaEtapas) {
  const etapa = await etapaNecessaria();
  if (!etapa) return json(res, 200, { ok: true }, { "Set-Cookie": cookieSessao(req, await criarSessao(), SESSAO_SEG) });
  if (!aceitaEtapas) return json(res, 401, { erro: "Feche e abra o app de novo para atualizar antes de entrar." }); // PWA antigo sem a tela do código
  const token = await tx((c) => de.novaEtapa(c, ID_ADMIN, etapa));
  json(res, 200, { etapa }, { "Set-Cookie": cookieSessao(req, token, 600, COOKIE_ETAPA) });
}
/** Etapa "cadastrar" aberta depois da senha, ou a sessão do Perfil (com a senha conferida antes). */
async function quemCadastra(c, req) {
  const e = await de.lerEtapa(c, valorCookie(req, COOKIE_ETAPA), "cadastrar");
  if (e) return { de: e.token_hash, etapa: e };
  if (!(await sessaoValida(req))) throw new ErroDuasEtapas(401, "Faça login de novo.");
  return { de: null };
}
const novaVersaoSessao = (c) => c.query(`INSERT INTO precos_admin (id, sessao_versao) VALUES (1, 1)
  ON CONFLICT (id) DO UPDATE SET sessao_versao = precos_admin.sessao_versao + 1, atualizado_em = now()`);

const rotasEtapa = {
  "GET /api/etapa": async (req, res) => {
    const t = valorCookie(req, COOKIE_ETAPA);
    const etapa = await tx(async (c) => ((await de.lerEtapa(c, t, "codigo")) ? "codigo" : (await de.lerEtapa(c, t, "cadastrar")) ? "cadastrar" : null));
    json(res, 200, { etapa });
  },
  "POST /api/etapa/confirmar": async (req, res) => {
    const { codigo } = await lerJson(req);
    const ok = await tx(async (c) => {
      const e = await de.lerEtapa(c, valorCookie(req, COOKIE_ETAPA), "codigo");
      if (!e) throw new ErroDuasEtapas(400, ENTRE_DE_NOVO);
      if (!(await de.segundaEtapa(c, ID_ADMIN, codigo))) { await de.errouEtapa(c, e); return false; }
      await de.fecharEtapa(c, e);
      return true;
    });
    if (!ok) throw new ErroDuasEtapas(400, ERRADO);
    json(res, 200, { ok: true }, { "Set-Cookie": [cookieSessao(req, await criarSessao(true), SESSAO_SEG), cookieSessao(req, "", 0, COOKIE_ETAPA)] });
  },
  "POST /api/duas-etapas/iniciar": async (req, res) => {
    const b = await lerJson(req);
    const r = await tx(async (c) => {
      const quem = await quemCadastra(c, req);
      if (!quem.de) { const s = await conferirSenha(ip(req), b.senha); if (!s.ok) return { erro: s.erro }; }
      return { qr: await de.iniciar(c, ID_ADMIN, contaAdmin(), { de: quem.de, codigoAtual: b.codigo }) };
    });
    if (r.erro) throw new ErroDuasEtapas(400, r.erro);
    if (!r.qr) throw new ErroDuasEtapas(400, ERRADO);
    json(res, 200, r.qr);
  },
  "POST /api/duas-etapas/ativar": async (req, res) => {
    const { codigo } = await lerJson(req);
    const reserva = await tx(async (c) => {
      const quem = await quemCadastra(c, req);
      const lista = await de.ativar(c, ID_ADMIN, quem.de, codigo);
      if (!lista) { if (quem.etapa) await de.errouEtapa(c, quem.etapa); return null; }
      await novaVersaoSessao(c); // derruba as sessões dos outros aparelhos
      return lista;
    });
    if (!reserva) throw new ErroDuasEtapas(400, ERRADO);
    json(res, 200, { reserva }, { "Set-Cookie": [cookieSessao(req, await criarSessao(true), SESSAO_SEG), cookieSessao(req, "", 0, COOKIE_ETAPA)] });
  },
};

/* ---------------- estado completo ---------------- */
async function estado() {
  const [config, tipos, custos, clientes, contratos] = await Promise.all([
    q("SELECT dados FROM precos_config WHERE id = 1"),
    q("SELECT * FROM precos_tipos ORDER BY ordem, nome"),
    q("SELECT * FROM precos_custos ORDER BY ordem, nome"),
    q("SELECT * FROM precos_clientes ORDER BY criado_em"),
    q(`SELECT id, numero, cliente_id, dados, status, assinado_nome, assinado_em, criado_em, atualizado_em,
              (pdf_assinado IS NOT NULL) AS tem_assinado
         FROM precos_contratos ORDER BY numero DESC`),
  ]);
  return {
    versao: VERSAO,
    config: { ...PADRAO.config, ...(config.rows[0]?.dados || {}), contratado: { ...PADRAO.config.contratado, ...(config.rows[0]?.dados?.contratado || {}) } },
    tipos: tipos.rows.map((t) => ({ id: t.id, nome: t.nome, exemplo: t.exemplo, horasMin: t.horas_min, horasMax: t.horas_max, mensalMin: t.mensal_min, mensalMax: t.mensal_max, inclui: t.inclui })),
    custos: custos.rows.map((c) => ({ id: c.id, nome: c.nome, valor: Number(c.valor) })),
    clientes: clientes.rows.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo_id, dev: Number(c.dev), mensal: Number(c.mensal), status: c.status, obs: c.obs, documento: c.documento, representante: c.representante, endereco: c.endereco, email: c.email, telefone: c.telefone })),
    contratos: contratos.rows.map((c) => ({ id: c.id, numero: c.numero, clienteId: c.cliente_id, dados: c.dados, status: c.status, temAssinado: c.tem_assinado, assinadoNome: c.assinado_nome, assinadoEm: c.assinado_em, criadoEm: c.criado_em })),
  };
}

/* ---------------- rotas da API ---------------- */
const rotas = [];
const rota = (metodo, padrao, fn) => rotas.push({ metodo, padrao: new RegExp(`^${padrao}$`), fn });

rota("GET", "/api/estado", async (req, res) => json(res, 200, await estado()));
rota("GET", "/api/duas-etapas", async (req, res) => json(res, 200, await de.resumo(pool, ID_ADMIN)));

rota("PUT", "/api/config", async (req, res) => {
  const b = await lerJson(req);
  const atual = (await q("SELECT dados FROM precos_config WHERE id = 1")).rows[0]?.dados || PADRAO.config;
  const c = b.contratado || {};
  const dados = {
    ...atual,
    horaMin: n(b.horaMin), horaMax: n(b.horaMax), horaPadrao: n(b.horaPadrao),
    descontoPrimeiro: Math.min(100, Math.max(0, n(b.descontoPrimeiro))), horasSuporteMes: n(b.horasSuporteMes),
    diaVencimento: Math.min(28, Math.max(1, n(b.diaVencimento) || 10)),
    cidadeForo: txt(b.cidadeForo, 80), formaPagamento: txt(b.formaPagamento, 80) || "Pix",
    contratado: { nome: txt(c.nome, 120), documento: txt(c.documento, 30), endereco: txt(c.endereco, 300), email: txt(c.email, 120), telefone: txt(c.telefone, 30) },
  };
  await q("INSERT INTO precos_config (id, dados) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET dados = $1, atualizado_em = now()", [dados]);
  json(res, 200, { ok: true });
});

rota("PUT", "/api/tipos/([\\w-]+)", async (req, res, [id]) => {
  const t = await lerJson(req);
  const hMin = Math.max(0, Math.round(n(t.horasMin))), mMin = Math.max(0, Math.round(n(t.mensalMin)));
  await q(
    `INSERT INTO precos_tipos (id, ordem, nome, exemplo, horas_min, horas_max, mensal_min, mensal_max, inclui)
     VALUES ($1, COALESCE((SELECT max(ordem) + 1 FROM precos_tipos), 0), $2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (id) DO UPDATE SET nome=$2, exemplo=$3, horas_min=$4, horas_max=$5, mensal_min=$6, mensal_max=$7, inclui=$8`,
    [id, txt(t.nome, 120) || "Sem nome", txt(t.exemplo, 200), hMin, Math.max(hMin, Math.round(n(t.horasMax))), mMin, Math.max(mMin, Math.round(n(t.mensalMax))), txt(t.inclui, 1000)],
  );
  json(res, 200, { ok: true });
});
rota("DELETE", "/api/tipos/([\\w-]+)", async (req, res, [id]) => { await q("DELETE FROM precos_tipos WHERE id = $1", [id]); json(res, 200, { ok: true }); });

rota("PUT", "/api/custos", async (req, res) => {
  const lista = (await lerJson(req)).custos;
  if (!Array.isArray(lista)) return json(res, 400, { erro: "Lista de custos inválida." });
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    await cli.query("DELETE FROM precos_custos");
    for (const [i, c] of lista.slice(0, 50).entries()) {
      await cli.query("INSERT INTO precos_custos (id, ordem, nome, valor) VALUES ($1,$2,$3,$4)", [txt(c.id, 40) || randomUUID(), i, txt(c.nome, 120) || "Custo", Math.max(0, n(c.valor))]);
    }
    await cli.query("COMMIT");
  } catch (e) { await cli.query("ROLLBACK"); throw e; } finally { cli.release(); }
  json(res, 200, { ok: true });
});

rota("PUT", "/api/clientes/([\\w-]+)", async (req, res, [id]) => {
  const c = await lerJson(req);
  const status = ["negociando", "fechado", "encerrado"].includes(c.status) ? c.status : "negociando";
  await q(
    `INSERT INTO precos_clientes (id, nome, tipo_id, dev, mensal, status, obs, documento, representante, endereco, email, telefone)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     ON CONFLICT (id) DO UPDATE SET nome=$2, tipo_id=$3, dev=$4, mensal=$5, status=$6, obs=$7, documento=$8, representante=$9, endereco=$10, email=$11, telefone=$12`,
    [id, txt(c.nome, 160) || "Cliente", txt(c.tipo, 40) || null, Math.max(0, n(c.dev)), Math.max(0, n(c.mensal)), status, txt(c.obs, 2000),
     txt(c.documento, 30), txt(c.representante, 160), txt(c.endereco, 300), txt(c.email, 120), txt(c.telefone, 30)],
  );
  json(res, 200, { ok: true });
});
rota("DELETE", "/api/clientes/([\\w-]+)", async (req, res, [id]) => { await q("DELETE FROM precos_clientes WHERE id = $1", [id]); json(res, 200, { ok: true }); });

// Contrato: os dados ficam congelados no momento em que é salvo (o PDF sai sempre igual).
rota("PUT", "/api/contratos/([\\w-]+)", async (req, res, [id]) => {
  const b = await lerJson(req);
  const atual = (await q("SELECT status FROM precos_contratos WHERE id = $1", [id])).rows[0];
  if (atual?.status === "assinado") return json(res, 409, { erro: "Contrato já assinado não pode ser alterado. Crie um aditivo ou um novo contrato." });
  const d = b.dados || {};
  if (!txt(d.contratante?.nome)) return json(res, 400, { erro: "Informe o nome do contratante." });
  if (d.modelo === "mensal" && !(Number(d.valores?.mensal) > 0)) return json(res, 400, { erro: "No contrato só de mensalidade, informe o valor da mensalidade." });
  await q(
    `INSERT INTO precos_contratos (id, cliente_id, dados) VALUES ($1,$2,$3)
     ON CONFLICT (id) DO UPDATE SET cliente_id=$2, dados=$3, atualizado_em=now()`,
    [id, txt(b.clienteId, 40) || null, d],
  );
  json(res, 200, { ok: true });
});
rota("POST", "/api/contratos/([\\w-]+)/status", async (req, res, [id]) => {
  const { status } = await lerJson(req);
  if (!["rascunho", "enviado", "cancelado"].includes(status)) return json(res, 400, { erro: "Situação inválida." });
  const r = await q("UPDATE precos_contratos SET status=$2, atualizado_em=now() WHERE id=$1 AND status <> 'assinado' RETURNING id", [id, status]);
  if (!r.rowCount) return json(res, 409, { erro: "Contrato não encontrado ou já assinado." });
  json(res, 200, { ok: true });
});
rota("DELETE", "/api/contratos/([\\w-]+)", async (req, res, [id]) => {
  const r = await q("DELETE FROM precos_contratos WHERE id=$1 AND status <> 'assinado' RETURNING id", [id]);
  if (!r.rowCount) return json(res, 409, { erro: "Contrato assinado não pode ser excluído (cancele se precisar)." });
  json(res, 200, { ok: true });
});

rota("GET", "/api/contratos/([\\w-]+)/pdf", async (req, res, [id]) => {
  const c = (await q("SELECT numero, dados FROM precos_contratos WHERE id = $1", [id])).rows[0];
  if (!c) return json(res, 404, { erro: "Contrato não encontrado." });
  const pdf = await gerarPdf(c.dados, c.numero);
  res.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="contrato-${String(c.numero).padStart(4, "0")}-${nomeArquivo(c.dados?.contratante?.nome)}.pdf"`, "Cache-Control": "no-store", ...SEGURANCA });
  res.end(pdf);
});

// Upload do PDF já assinado no gov.br (corpo = o próprio PDF).
rota("POST", "/api/contratos/([\\w-]+)/assinado", async (req, res, [id]) => {
  const corpo = await lerCorpo(req, MAX_PDF);
  if (corpo.subarray(0, 5).toString() !== "%PDF-") return json(res, 400, { erro: "Envie o arquivo PDF assinado." });
  let nomeBruto = String(req.headers["x-nome-arquivo"] || "contrato-assinado.pdf");
  try { nomeBruto = decodeURIComponent(nomeBruto); } catch { nomeBruto = "contrato-assinado.pdf"; }
  const nome = txt(nomeBruto, 200);
  const r = await q(
    "UPDATE precos_contratos SET pdf_assinado=$2, assinado_nome=$3, assinado_em=now(), status='assinado', atualizado_em=now() WHERE id=$1 AND status <> 'cancelado' RETURNING id",
    [id, corpo, nome],
  );
  if (!r.rowCount) return json(res, 404, { erro: "Contrato não encontrado ou cancelado." });
  json(res, 200, { ok: true });
});
rota("GET", "/api/contratos/([\\w-]+)/assinado", async (req, res, [id]) => {
  const c = (await q("SELECT numero, dados, pdf_assinado FROM precos_contratos WHERE id = $1", [id])).rows[0];
  if (!c?.pdf_assinado) return json(res, 404, { erro: "Ainda não há PDF assinado." });
  res.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="contrato-${String(c.numero).padStart(4, "0")}-${nomeArquivo(c.dados?.contratante?.nome)}-assinado.pdf"`, "Cache-Control": "no-store", ...SEGURANCA });
  res.end(c.pdf_assinado);
});

/* ---------------- arquivos estáticos ---------------- */
async function arquivo(caminho) {
  const alvo = normalize(join(RAIZ, caminho));
  if (alvo !== RAIZ && !alvo.startsWith(RAIZ + sep)) return null;
  try {
    const s = await stat(alvo);
    return s.isDirectory() ? arquivo(join(caminho, "index.html")) : { alvo, corpo: await readFile(alvo) };
  } catch { return null; }
}

/* ---------------- servidor ---------------- */
await migrar(PADRAO);
await q(de.ddl); // tabelas das duas etapas (idempotente)
const servidor = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  const caminho = url.pathname;
  try {
    if (caminho === "/health") {
      // Prazo curto: banco fora responde 503 em até 3 s (a versão é a do app, usada pelo aviso de atualização).
      let prazo;
      const ok = await Promise.race([q("SELECT 1").then(() => true, () => false), new Promise((r) => { prazo = setTimeout(() => r(false), 3000); })]);
      clearTimeout(prazo);
      return json(res, ok ? 200 : 503, { ok, versao: VERSAO });
    }

    if (caminho === "/api/login" && req.method === "POST") {
      const b = await lerJson(req);
      const r = await tentarLogin(ip(req), b.login, b.senha);
      if (!r.ok) return json(res, 401, { erro: r.erro });
      return await depoisDaSenha(req, res, b.etapas === true);
    }
    const etapa = rotasEtapa[`${req.method} ${caminho}`];
    if (etapa) {
      if (req.method !== "GET" && req.headers["x-precos"] !== "1") return json(res, 403, { erro: "Requisição recusada." });
      return await etapa(req, res);
    }
    // Criar a senha nova com o código de 6 números enviado por e-mail (antes do login).
    if (caminho.startsWith("/api/senha/") && req.method === "POST") {
      if (req.headers["x-precos"] !== "1") return json(res, 403, { erro: "Requisição recusada." });
      const b = await lerJson(req);
      if (caminho === "/api/senha/pedir") {
        await pedirCodigo(ip(req), b.login);
        return json(res, 200, { ok: true, msg: "Se a conta tiver e-mail cadastrado, o código chega em instantes." });
      }
      if (caminho === "/api/senha/verificar") { const r = await verificarCodigo(b.codigo); return json(res, r.ok ? 200 : 400, r); }
      if (caminho === "/api/senha/confirmar") {
        const r = await confirmarCodigo(b.codigo, b.senha);
        if (!r.ok) return json(res, 400, r);
        return await depoisDaSenha(req, res, true); // senha nova não pula o código do autenticador
      }
    }
    if (caminho === "/api/logout" && req.method === "POST") {
      await encerrarSessao(req);
      return json(res, 200, { ok: true }, { "Set-Cookie": cookieSessao(req, "", 0) });
    }
    if (caminho === "/api/sessao") return json(res, 200, { logado: await sessaoValida(req), versao: VERSAO });

    if (caminho.startsWith("/api/")) {
      if (!(await sessaoValida(req))) return json(res, 401, { erro: "Faça login de novo." });
      // Proteção extra contra envio de formulário de outro site.
      if (req.method !== "GET" && req.headers["x-precos"] !== "1") return json(res, 403, { erro: "Requisição recusada." });
      for (const r of rotas) {
        const m = r.metodo === req.method && caminho.match(r.padrao);
        if (m) return await r.fn(req, res, m.slice(1));
      }
      return json(res, 404, { erro: "Rota não encontrada." });
    }

    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, SEGURANCA); return res.end(); }
    let decodificado;
    try { decodificado = decodeURIComponent(caminho); } catch { decodificado = "/"; }
    const achado = await arquivo(decodificado);
    if (!achado) {
      const erro = await arquivo("/erro.html");
      res.writeHead(404, { "Content-Type": TIPOS[".html"], ...SEGURANCA });
      return res.end(req.method === "HEAD" ? undefined : erro?.corpo);
    }
    const ext = extname(achado.alvo);
    // .js sem cache longo: o index.html novo nunca carrega um app.js antigo guardado no aparelho.
    const semCache = ext === ".html" || ext === ".js" || ext === ".webmanifest";
    res.writeHead(200, { "Content-Type": TIPOS[ext] || "application/octet-stream", "Cache-Control": semCache ? "no-cache" : "public, max-age=604800", ...SEGURANCA });
    res.end(req.method === "HEAD" ? undefined : achado.corpo);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, e.status || 500, { erro: e.status ? e.message : "Erro no servidor. Tente de novo." });
    else res.end();
  }
}).listen(PORTA, () => {
  console.log(`Preços EFCsys v${VERSAO} na porta ${PORTA}`);
});

// Encerramento calmo (atualização na Shard): termina os pedidos em andamento, fecha o banco e sai; no máximo 8 s.
let saindo = false;
async function encerrar(sinal) {
  if (saindo) return;
  saindo = true;
  console.log(`Encerrando (${sinal})…`);
  const forcar = setTimeout(() => { servidor.closeAllConnections(); process.exit(1); }, 8000);
  await new Promise((ok) => { servidor.close(ok); servidor.closeIdleConnections(); });
  await pool.end().catch((e) => console.error("Banco ao encerrar:", e.message));
  clearTimeout(forcar);
  process.exit(0);
}
for (const s of ["SIGTERM", "SIGINT"]) process.once(s, () => encerrar(s));
