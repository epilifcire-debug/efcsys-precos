// Banco Postgres (Shard Cloud). As tabelas são criadas sozinhas na primeira execução.
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Falta a variável DATABASE_URL (endereço do Postgres).");
  process.exit(1);
}

// Shard/Postgres gerenciado costuma exigir SSL; DATABASE_SSL=false desliga (ex.: banco local).
const ssl = process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: false };
export const pool = new pg.Pool({ connectionString: url, ssl, max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 3000 });
// Sem isto, reiniciar o banco derruba o app: o erro de uma conexão parada vira exceção não tratada.
pool.on("error", (e) => console.error("Banco: conexão perdida", e.message));

export const q = (text, params) => pool.query(text, params);

export async function migrar(padrao) {
  await q(`
    CREATE TABLE IF NOT EXISTS precos_config (
      id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      dados jsonb NOT NULL,
      atualizado_em timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS precos_tipos (
      id text PRIMARY KEY,
      ordem integer NOT NULL DEFAULT 0,
      nome text NOT NULL,
      exemplo text NOT NULL DEFAULT '',
      horas_min integer NOT NULL DEFAULT 0,
      horas_max integer NOT NULL DEFAULT 0,
      mensal_min integer NOT NULL DEFAULT 0,
      mensal_max integer NOT NULL DEFAULT 0,
      inclui text NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS precos_custos (
      id text PRIMARY KEY,
      ordem integer NOT NULL DEFAULT 0,
      nome text NOT NULL,
      valor numeric(10,2) NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS precos_clientes (
      id text PRIMARY KEY,
      nome text NOT NULL,
      tipo_id text,
      dev numeric(12,2) NOT NULL DEFAULT 0,
      mensal numeric(12,2) NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'negociando',
      obs text NOT NULL DEFAULT '',
      documento text NOT NULL DEFAULT '',
      representante text NOT NULL DEFAULT '',
      endereco text NOT NULL DEFAULT '',
      email text NOT NULL DEFAULT '',
      telefone text NOT NULL DEFAULT '',
      criado_em timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS precos_contratos (
      id text PRIMARY KEY,
      numero serial,
      cliente_id text REFERENCES precos_clientes(id) ON DELETE SET NULL,
      dados jsonb NOT NULL,
      status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','enviado','assinado','cancelado')),
      pdf_assinado bytea,
      assinado_nome text,
      assinado_em timestamptz,
      criado_em timestamptz NOT NULL DEFAULT now(),
      atualizado_em timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS precos_login_tentativas (
      chave text PRIMARY KEY,
      tentativas integer NOT NULL DEFAULT 0,
      bloqueado_ate timestamptz
    );
    CREATE TABLE IF NOT EXISTS precos_sessoes_encerradas (
      id text PRIMARY KEY,
      expira_em timestamptz NOT NULL
    );
    -- Senha criada pelo código de e-mail. base_env_hash: o ADMIN_SENHA_HASH que valia na troca (se mudar na Shard, o env volta a valer).
    CREATE TABLE IF NOT EXISTS precos_admin (
      id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      senha_hash text,
      base_env_hash text,
      sessao_versao integer NOT NULL DEFAULT 0,
      atualizado_em timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS precos_codigos_senha (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      codigo_hash text NOT NULL,
      expira_em timestamptz NOT NULL,
      tentativas integer NOT NULL DEFAULT 0,
      usado boolean NOT NULL DEFAULT false,
      criado_em timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS precos_codigo_pedidos_ip (
      ip text NOT NULL,
      criado_em timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS precos_codigo_pedidos_ip_idx ON precos_codigo_pedidos_ip (ip, criado_em);
  `);

  // Primeira execução: grava os valores de referência (júnior).
  const { rowCount } = await q("SELECT 1 FROM precos_config WHERE id = 1");
  if (rowCount === 0) {
    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      await cliente.query("INSERT INTO precos_config (id, dados) VALUES (1, $1)", [padrao.config]);
      for (const [i, t] of padrao.tipos.entries()) {
        await cliente.query(
          `INSERT INTO precos_tipos (id, ordem, nome, exemplo, horas_min, horas_max, mensal_min, mensal_max, inclui)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
          [t.id, i, t.nome, t.exemplo, t.horasMin, t.horasMax, t.mensalMin, t.mensalMax, t.inclui],
        );
      }
      for (const [i, c] of padrao.custos.entries()) {
        await cliente.query("INSERT INTO precos_custos (id, ordem, nome, valor) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING", [c.id, i, c.nome, c.valor]);
      }
      await cliente.query("COMMIT");
      console.log("Banco preparado com os valores de referência.");
    } catch (e) {
      await cliente.query("ROLLBACK");
      throw e;
    } finally {
      cliente.release();
    }
  }
}
