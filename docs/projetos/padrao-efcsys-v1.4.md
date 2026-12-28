# Preços EFCsys no padrão EFCsys (v1.4.0)
Status: pronto (na branch, aguardando o sim do Eric para publicar)

## Problema e objetivo
O app já tem PWA, versão na tela, login por usuário ou e-mail, transição "virar" e aviso de versão nova. Falta, pelo EFCsys.md:
1. **Recuperar senha por código de 6 números** (hoje é manual: gerar hash no PC e trocar `ADMIN_SENHA_HASH` na Shard).
2. **Telas de erro próprias**: hoje uma tela só serve de 404 e de "sem internet"; falta a de erro ao carregar.
3. **Página de atualização completa**: mostrar `vAtual → vNova`, botão "Depois" e estado "Atualizando…".
4. **Base de celular**: campos em 16px, `:active`, hover só com mouse, `interactive-widget`, `theme-color` claro/escuro.
5. **Ícones**: `apple-touch-icon` com fundo sólido; botão "Instalar app" quando o navegador permite; skeleton na abertura.

Dá certo quando: o Eric pede o código pelo login, recebe no e-mail, digita, cria a senha nova e entra; sessões antigas caem; o resto do app segue igual.

## Fora do escopo
- Troca de senha estando logado, criar conta, mais usuários (o app é só do Eric).
- Mudar visual, cores, fontes, transição ou funções de preços/clientes/contratos.
- Logo nova: entra quando o Eric mandar as imagens do Gemini.

## Como funciona (recuperar senha)
O app não tem bot de WhatsApp, então o código vai por **e-mail** (para `ADMIN_EMAIL`).
1. Login → "Esqueceu a senha?" (transição "virar") → campo "Usuário ou e-mail" → "Enviar código".
2. Resposta sempre igual: "Se a conta tiver e-mail cadastrado, o código chega em instantes." (mesmo se o login não bater, se o e-mail não estiver configurado ou se o envio falhar).
3. Tela do código: animação padrão (`otp.css` do efcsys-skills, com as cores do app). "Reenviar código" e "Voltar para entrar".
4. Acertou → visto verde → nova senha + confirmar (mínimo 8, igual ao `gerar-senha.js`) → salva e entra com a transição de tela cheia.
5. Sem acesso ao e-mail: um "Sem acesso ao e-mail?" recolhido mostra o caminho antigo (hash na Shard), que continua valendo (é o fallback do Admin Master).

## Dados e permissões
Tabelas novas (criadas no `migrar`, sem tocar nas atuais):
- `precos_admin (id=1, senha_hash, base_env_hash, sessao_versao int)`: senha criada pelo código. `base_env_hash` guarda o `ADMIN_SENHA_HASH` que valia quando a senha foi trocada; se o Eric trocar o hash na Shard depois, o do painel volta a valer (a linha é ignorada).
- `precos_codigos_senha (id, codigo_hash, expira_em, tentativas, usado, criado_em)`: só o HMAC-SHA256 do código (segredo `SESSION_SECRET`). Vale 10 min, uso único, pedir outro invalida o anterior, 5 erros mata.
- `precos_codigo_pedidos (chave, criado_em)`: limite de 3 pedidos/hora na conta e 10/hora por IP.

Sessão: o cookie passa a levar `v` (versão da sessão). `sessaoValida` confere com `precos_admin.sessao_versao`; trocar a senha soma 1 e derruba todos os aparelhos. Cookies antigos (sem `v`) valem como versão 0, então ninguém é deslogado ao publicar.

## Onde mexer
- `src/auth.js`: senha do banco ou do env, versão da sessão.
- `src/codigo.js` (novo): pedir, verificar, confirmar, e-mail.
- `src/db.js`: três tabelas novas.
- `index.js`: rotas `POST /api/senha/pedir|verificar|confirmar` (antes da checagem de sessão, com o cabeçalho `x-precos`), 404 e versão 1.4.0.
- `public/index.html`: cards do código, CSS do OTP, base de celular, erro ao carregar, aviso de versão, instalar, skeleton.
- `public/erro.html` (404), `public/offline.html` (novo), `public/sw.js`, `manifest`, `icons/apple-touch-icon.png`.
- Variáveis novas: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USUARIO`, `SMTP_SENHA`, `EMAIL_REMETENTE`.
- Dependência nova: `nodemailer` (Node não tem SMTP próprio).

## Decisões
- E-mail por SMTP (serve Gmail com senha de app, ou qualquer provedor). Sem SMTP configurado, o app não quebra: registra no log e responde igual.
- Senha mínima 8 (o app já pedia 8; a skill pede no mínimo 6).
- HMAC com `SESSION_SECRET` (a skill permite o segredo de sessão existente) para não criar segredo novo.

## Riscos e como voltar atrás
- Erro no login novo trancaria o Eric: o caminho do hash na Shard continua valendo e vence a senha do banco quando muda. Voltar: publicar a v1.3.1 (tabelas novas ficam paradas, sem efeito). Atenção: na v1.3.1 volta a valer a senha do ADMIN_SENHA_HASH, não a criada pelo código.
- E-mail cair no spam: aviso na tela de código para olhar o spam.

## Testes de aceite
- Login com usuário e com e-mail, senha do env; erro conta tentativas como antes.
- Pedir código com login errado, sem SMTP e com SMTP: mesma resposta; só o certo grava código.
- Código errado 5x morre; vence em 10 min; reenviar invalida o anterior; 4º pedido na hora é barrado em silêncio.
- Confirmar grava a senha, entra, e um cookie antigo passa a dar 401. Senha nova funciona; senha do env não.
- Trocar `ADMIN_SENHA_HASH` → senha do env volta a valer.
- 404 numa rota qualquer; offline mostra `offline.html`; aviso de versão com as duas versões.

## Revisão dos peixinhos
Peixinho Geral (1 rodada), todas aceitas:
- offline.html não pode tirar o app do ar sem internet → navegação usa index.html primeiro e offline.html só se ele não estiver guardado.
- base_env_hash ignora só a senha; sessao_versao vale sempre (cookie roubado não volta a valer).
- Corrida em verificar/pedir → tentativa gasta antes de comparar (UPDATE … RETURNING) e trava de transação no pedido.
- SMTP lento travaria a resposta e revelaria o login → envio sem esperar, timeouts de 10 s. Porta de saída da Shard ainda não testada.
- vNova do aviso vem de /health com no-store.
- OTP reescrito sem React; só o CSS do modelo foi copiado.
- Tabela de pedidos sem chave primária (por IP); limite da conta conta os códigos da última hora.
- Erro ao carregar: quando /api/sessao responde erro ou o painel não monta.
- theme-color claro/escuro cortado (o app só tem tema escuro).
- apple-touch-icon: feito com o ícone do Gemini que o Eric mandou no meio do trabalho.
- Voltar para a v1.3.1 depois de trocar a senha pelo código faz valer de novo a senha antiga da Shard (registrado nos riscos).
- Versão trocada em index.js, index.html, sw.js, package.json, erro.html e offline.html.
