// Gera o hash da sua senha e um segredo de sessão para colar nas variáveis da Shard.
// Uso: node scripts/gerar-senha.js "sua senha forte"
import { randomBytes } from "node:crypto";
import { gerarHash } from "../src/senha.js";

const senha = process.argv[2];
if (!senha || senha.length < 8) {
  console.error('Use: node scripts/gerar-senha.js "sua senha com 8+ caracteres"');
  process.exit(1);
}
console.log(`ADMIN_SENHA_HASH=${gerarHash(senha)}`);
console.log(`SESSION_SECRET=${randomBytes(32).toString("hex")}`);
