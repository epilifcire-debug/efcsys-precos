# Preços · EFCsys

Tabela de preços, calculadora, clientes e **contratos** da EFCsys. PWA instalável no celular, com login (só você).

## O que tem
- **Calcular:** tipo de projeto, horas, valor-hora, desconto de primeiro cliente e custos de hospedagem → desenvolvimento, mensalidade e total do 1º ano. Botão para gerar contrato com esses valores.
- **Tabela:** tipos de projeto com faixas de horas, desenvolvimento e mensalidade (valores de programador júnior), editáveis.
- **Clientes:** o que foi cobrado de cada um, dados para contrato e total de mensalidades ativas.
- **Contratos:** gera o PDF do contrato de prestação de serviços; você e o cliente assinam no gov.br; você sobe o PDF assinado e o contrato fica como Assinado (não pode mais ser editado).
- **Ajustes:** seus dados (aparecem no contrato), valor-hora, padrões do contrato e custos.

## Esqueci a senha (código por e-mail)
No login, toque em **Esqueceu a senha?**, digite seu usuário ou e-mail e o app manda um código de 6 números para o `ADMIN_EMAIL`. Digite o código, crie a senha nova (8+ caracteres) e você já entra; os outros aparelhos saem da conta.
- Precisa das variáveis `SMTP_*` (veja o `.env.example`). Com Gmail, use uma senha de app.
- O código vale 10 minutos, morre com 5 erros e só o último pedido vale (até 3 por hora).
- Sem acesso ao e-mail: gere um hash novo com `node scripts/gerar-senha.js` e troque o `ADMIN_SENHA_HASH` na Shard. Ao mudar o hash, ele volta a valer no lugar da senha criada pelo código.

## Assinatura pelo gov.br
O gov.br não libera integração automática para apps particulares, então o fluxo é:
1. Baixe o PDF do contrato no app.
2. Assine em https://assinador.iti.br (conta gov.br prata ou ouro) e baixe o PDF assinado.
3. Envie esse PDF ao cliente (botão de WhatsApp no app). Ele assina o mesmo arquivo e devolve.
4. Suba o PDF com as duas assinaturas no app.

> O texto do contrato (`src/contrato.js`) é um modelo de referência. Revise com um advogado antes de usar.

## Publicar na Shard Cloud
1. Crie um **banco Postgres** na Shard e copie o endereço de conexão.
2. No seu PC, gere a senha: `node scripts/gerar-senha.js "sua senha forte"` → copie `ADMIN_SENHA_HASH` e `SESSION_SECRET`.
3. Crie a aplicação **Node** a partir deste repositório (branch `main`), arquivo principal `index.js`.
4. Cadastre as variáveis do `.env.example` no painel (nunca no repositório).
5. As tabelas são criadas sozinhas na primeira execução. Teste `/health`.
6. Abra no celular, entre e toque em **Instalar app**.

## Dados
Mapa dos dados pessoais (LGPD): `docs/dados.md`.
Tudo fica no Postgres. O celular guarda uma cópia da última consulta para abrir sem internet (só leitura).
Em Ajustes → Exportar cópia (JSON) você baixa um backup.

## Nova versão
Atualize `VERSAO` em `index.js` e `public/app.js`, `version` no `package.json`, a versão em `public/erro.html` e `public/offline.html`, e `CACHE` em `public/sw.js` (arquivo novo em `public/` entra também em `ARQUIVOS`).

## Rodar no PC
```
npm install
DATABASE_URL=... DATABASE_SSL=false ADMIN_USUARIO=eric ADMIN_SENHA_HASH=... SESSION_SECRET=... PORT=3000 node index.js
```

---
by: efcsys · https://www.efcsys.com
