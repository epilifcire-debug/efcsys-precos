# Preços · EFCsys

Tabela de preços e calculadora de projetos da EFCsys. PWA instalável no celular, funciona offline.
Uso pessoal: **mantenha este repositório privado**.

## O que tem
- **Calcular:** escolhe o tipo de projeto, horas, valor-hora, desconto de primeiro cliente e custos de hospedagem.
  Mostra desenvolvimento, mensalidade sugerida e total do 1º ano, e copia um resumo de proposta.
- **Tabela:** tipos de projeto com faixas de horas, desenvolvimento e mensalidade (valores de programador júnior).
- **Clientes:** o que foi cobrado de cada cliente e o total de mensalidades ativas.
- **Ajustes:** valor-hora, custos mensais, backup (exportar/importar) e PIN do aparelho.

## Onde ficam os dados
Tudo o que você edita fica salvo **só no aparelho** (armazenamento do navegador). Nada vai para servidor.
Os valores de referência do código (`PADRAO` em `public/index.html`) aparecem para quem abrir o endereço;
nomes de clientes e valores fechados ficam só no seu celular. Faça backup em Ajustes → Exportar backup.

## Publicar na Shard Cloud
1. Crie a aplicação a partir deste repositório (branch `main`), runtime Node, arquivo principal `index.js`, memória mínima.
2. Não há variáveis obrigatórias (veja `.env.example`).
3. Abra o endereço no celular e use "Adicionar à tela inicial" / "Instalar app".

## Nova versão
Troque `VERSAO` em `public/index.html` e `CACHE` em `public/sw.js` (ex.: `v1.0.1` / `precos-v1.0.1`) antes do push.

## Rodar no PC
`node index.js` e abra http://localhost (ou `PORT=3000 node index.js`).

---
by: efcsys · https://www.efcsys.com
