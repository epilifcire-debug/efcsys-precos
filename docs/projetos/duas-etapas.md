# Duas etapas (Google Authenticator)
Status: programado e testado na branch `duas-etapas` (29/12/2026); falta publicar, o Eric cadastrar o celular e ligar `obrigatoria`

## Problema e objetivo
Regra do Eric (28/12/2026): Admin e Admin Master entram só com senha **e** código do Google Authenticator. O Preços tem um usuário só, o Eric (Admin Master), então a regra vale para o único login. Mesmo modelo do Técnica Gestão (piloto).

## Como funciona
`DUAS_ETAPAS`: `opcional` (padrão), `obrigatoria`, `desligada` (emergência).
- `POST /api/login` com a senha certa: se o código é cobrado, não cria sessão; abre a etapa (cookie `precos_etapa`, 10 min) e responde `etapa: codigo` ou `cadastrar`.
- `POST /api/senha/confirmar` (senha nova pelo código do e-mail) faz o mesmo: senha nova não pula o autenticador.
- `GET /api/etapa`, `POST /api/etapa/confirmar`, `POST /api/duas-etapas/iniciar`, `POST /api/duas-etapas/ativar`, `GET /api/duas-etapas`. As rotas sem sessão pedem o cabeçalho `x-precos`.
- A sessão (cookie assinado) leva `d: 1` quando nasceu com a segunda etapa. Sem isso, ela não vale quando o código é cobrado.
- Ativar o cadastro soma 1 em `sessao_versao`: os outros aparelhos saem.
- Telas: código nas 6 caixas animadas (mesma tela do código de senha), "usar código de reserva", cadastro com QR, botão "Abrir no autenticador" e chave para copiar, códigos de reserva uma vez; cartão em Ajustes.

## Regras
Iguais ao Técnica: TOTP SHA-1/6 números/30 s com um passo de tolerância e sem repetir passo; 5 erros matam a etapa; 10 erros em 15 min ou 30 em 24 h travam o autenticador (a reserva continua valendo); 8 códigos de reserva de uso único, só o hash no banco; segredo cifrado (AES-256-GCM) com o `SESSION_SECRET`; trocar de celular pede senha e código atual.

## Dados
Tabelas `precos_duas_etapas`, `precos_codigos_reserva`, `precos_etapas_pendentes` e `precos_erros_2fa`, criadas ao subir por `src/duasEtapas.js`. Nada é apagado. Pacote novo: `uqr` (desenha o QR, sem dependências).

## Riscos e como voltar atrás
- Perdeu celular e reserva: `DUAS_ETAPAS=desligada` no painel da Shard, entrar só com a senha, cadastrar de novo em Ajustes e voltar a variável.
- Trocar o `SESSION_SECRET` apaga o cadastro (e derruba as sessões, como já acontecia).
- Voltar ao deploy anterior é seguro: as tabelas novas ficam sem uso.

## Testes
`npm run test:duas-etapas` com `TESTE_DB`: vetores da RFC 6238, regras no banco e a API nos três modos.
