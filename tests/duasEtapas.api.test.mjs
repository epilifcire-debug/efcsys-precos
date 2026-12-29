// Duas etapas pela API, num Postgres local: TESTE_DB=postgres://... node --test tests/duasEtapas.api.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { gerarHash } from "../src/senha.js";
import { aparelho, subir, totp } from "./harness.mjs";

const url = process.env.TESTE_DB;
const PORTA = 3918, BASE = `http://127.0.0.1:${PORTA}`;
const H = { "x-precos": "1" };
const env = (modo) => ({ DATABASE_URL: url, DATABASE_SSL: "false", ADMIN_USUARIO: "eric", ADMIN_SENHA_HASH: gerarHash("senhaforte1"), SESSION_SECRET: "s".repeat(40), DUAS_ETAPAS: modo });
const srv = (modo) => subir("node", ["index.js"], { cwd: new URL("..", import.meta.url).pathname, env: env(modo), porta: PORTA });
const entrar = (a, extra = {}) => a.req("POST", "/api/login", { login: "eric", senha: "senhaforte1", etapas: true, ...extra }, H);

test("duas etapas do Preços", { skip: !url }, async () => {
  const banco = new pg.Pool({ connectionString: url });
  await banco.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  let s = await srv("opcional");
  try {
    const a = aparelho(BASE), b = aparelho(BASE);
    assert.deepEqual((await entrar(a)).j, { ok: true });
    await entrar(b);
    assert.equal((await a.req("GET", "/api/estado")).status, 200);
    assert.deepEqual((await a.req("GET", "/api/duas-etapas")).j, { ativo: false, reserva: 0, modo: "opcional" });
    assert.equal((await a.req("POST", "/api/duas-etapas/iniciar", { senha: "senhaforte1" })).status, 403, "sem o cabeçalho do app");
    assert.equal((await a.req("POST", "/api/duas-etapas/iniciar", { senha: "errada" }, H)).status, 400);
    const qr = (await a.req("POST", "/api/duas-etapas/iniciar", { senha: "senhaforte1" }, H)).j;
    assert.match(qr.svg, /^<svg/);
    const at = await a.req("POST", "/api/duas-etapas/ativar", { codigo: totp(qr.chave) }, H);
    assert.equal(at.j.reserva.length, 8);
    assert.equal((await a.req("GET", "/api/estado")).status, 200, "quem ativou continua dentro");
    assert.equal((await b.req("GET", "/api/estado")).status, 401, "o outro aparelho cai");

    const c = aparelho(BASE);
    assert.equal((await c.req("POST", "/api/login", { login: "eric", senha: "senhaforte1" })).status, 401, "app antigo sem a tela do código");
    assert.deepEqual((await entrar(c)).j, { etapa: "codigo" });
    assert.equal((await c.req("GET", "/api/estado")).status, 401);
    assert.equal((await c.req("GET", "/api/etapa")).j.etapa, "codigo");
    assert.equal((await c.req("POST", "/api/etapa/confirmar", { codigo: "123456" }, H)).status, 400);
    assert.equal((await c.req("POST", "/api/etapa/confirmar", { codigo: at.j.reserva[0] }, H)).status, 200);
    assert.equal((await c.req("GET", "/api/estado")).status, 200);
    // um cookie de sessão sem a segunda etapa (como os de antes da v1.5) não vale mais
    assert.equal((await aparelho(BASE).req("GET", "/api/estado")).status, 401);
    // trocar de celular pelo Ajustes pede o código atual
    assert.equal((await c.req("POST", "/api/duas-etapas/iniciar", { senha: "senhaforte1", codigo: "000000" }, H)).status, 400);
    assert.equal((await c.req("POST", "/api/duas-etapas/iniciar", { senha: "senhaforte1", codigo: at.j.reserva[1] }, H)).status, 200);
    await s.parar();

    // obrigatoria sem cadastro: cadastra logo depois da senha
    await banco.query("DELETE FROM precos_duas_etapas; DELETE FROM precos_codigos_reserva");
    s = await srv("obrigatoria");
    const d = aparelho(BASE);
    assert.equal((await d.req("GET", "/api/estado")).status, 401);
    assert.deepEqual((await entrar(d)).j, { etapa: "cadastrar" });
    const q2 = (await d.req("POST", "/api/duas-etapas/iniciar", {}, H)).j;
    assert.equal((await d.req("POST", "/api/duas-etapas/ativar", { codigo: totp(q2.chave) }, H)).j.reserva.length, 8);
    assert.equal((await d.req("GET", "/api/estado")).status, 200);
    await s.parar();

    s = await srv("desligada");
    const e = aparelho(BASE);
    assert.deepEqual((await entrar(e)).j, { ok: true });
    assert.equal((await e.req("GET", "/api/estado")).status, 200);
  } finally { await s.parar(); await banco.end(); }
});
