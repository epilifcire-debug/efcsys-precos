# Preços EFCsys v1.6.0 — padrões, visual e dinamismo (nível Leve)

Pedido do Eric (29/12/2026): mesma revisão do Wine v2.0.2, "tudo, com a etiqueta".
App de um usuário só (o Eric), sem dado de terceiros digitando no app.

## O que muda
1. **Animação própria `etiqueta`** (substitui `virar` no card e a íris em tela cheia, que repete o Cortesias).
   - Troca no card (entrar ↔ recuperar ↔ código ↔ duas etapas): a etiqueta entra pendurada no barbante, balança, cresce até cobrir o card; troca o conteúdo; o ilhó (furo) se abre no meio e mostra o card novo.
   - Depois do login: o mesmo em tela cheia; segura coberta enquanto o painel carrega; o ilhó abre já no painel.
   - Abertura já logado: camada `#abertura` no `index.html` (fora do `#app`), só CSS para aparecer depois de 300 ms e mostrar "Tentar de novo" aos 10 s; logo no meio da etiqueta. `app.js` chama `abrirApp()` quando o painel está na tela; no login e na tela de erro tira sem animar.
   - Código em `public/etiqueta.js` (sem dependência, import dinâmico). `prefers-reduced-motion`: troca na hora.
   - Tempos iguais ao padrão: ~1,3 s depois do login, 0,65 s ao abrir.
2. **Servidor**: script do `index.html` vai para `public/app.js`; `offline.html` sem `onclick`. CSP do `backend/modelo/http.mjs` entra como `Content-Security-Policy-Report-Only` (passa a valer de verdade numa versão seguinte, depois de usar com o console aberto). HSTS e Permissions-Policy. Encerramento calmo (SIGTERM/SIGINT fecha o servidor e o banco). `/health` com prazo de 3 s e 503 se o banco falhar (continua dando a versão, que o aviso de atualização usa).
3. **LGPD**: `docs/dados.md` (dados dos clientes, contratos, cópia no celular).
4. **Visual** (identidade preservada: escuro, ciano #06B6D4, etiqueta de preço):
   - Fonte de títulos e valores: Barlow Condensed (600/700, latin, woff2 servido pelo próprio app). Motivo: etiqueta de preço de mercado usa letra condensada e número grande. Texto de interface segue system-ui.
   - Cabeçalho com o símbolo do app.
   - Calculadora: "a cobrar" e "mensalidade" em destaque; o valor que mudou acende por um instante.
   - Contratos: ações principais à vista, o resto em "Mais".
   - Estados vazios com a etiqueta balançando.
5. **Dinamismo leve (CSS, parado com reduzir movimento)**: marcador que desliza na barra de baixo; cards entram em cascata só ao trocar de aba; carimbo "ASSINADO"; pílula "Aguardando assinatura" com pulso lento.
6. Versão 1.6.0 em todos os lugares + `CACHE` do SW (com os arquivos novos).

## Fora do escopo
Banco e rotas da API não mudam. SMTP_* e o plano de 256 MB são do painel da Shard (com o sim do Eric).

## Riscos e como conferir
- Mover o script: tudo que era global continua global (script clássico, `defer`). Conferir login, duas etapas, código, todas as abas, diálogos, offline e aviso de versão.
- CSP em Report-Only não bloqueia nada.
- Abertura: sessão vencida vai ao login sem ficar coberta; servidor fora vai à tela de erro sem ficar coberta; offline com cópia abre o painel.
- SW: PWA antigo pega a versão nova pelo aviso; arquivos novos entram no cache.
- Memória medida antes e depois (hoje ~30 MB na Shard).

## Revisão do peixinho (29/12) e o que foi feito
- `.js` com cache de 7 dias → agora `.js` sai `no-cache` (o SW já é rede primeiro); `.woff2` no `TIPOS`.
- `ARQUIVOS` do SW conferidos um a um (addAll é tudo ou nada); `transicoes-login.js` saiu do app e do cache.
- Camada presa: `#abertura` sai em `telaLogin()`, `telaErro()`, em `error`/`unhandledrejection` e se o `etiqueta.js` não carregar; `/api/sessao` com prazo de 8 s (AbortController, não `AbortSignal.timeout`).
- Abertura em menos de 300 ms: `abrirApp` confere `visibility` e sai sem animar.
- Cabeçalhos: mantidos `no-referrer` e `X-Robots-Tag`; HSTS sem `includeSubDomains`. `offline.html` com `<a href="">`.
- Servidor guardado em variável; encerramento com prazo de 8 s; `connectionTimeoutMillis: 3000` no pool.
- Reduzir movimento cobre todas as animações novas; segunda chamada durante a transição é ignorada.
- "Mais" com `<details>` (Esc fecha e volta o foco), carimbo com `aria-hidden`.
- Recusado: tirar os 1,5 s do visto verde do código antes da transição — é a animação padrão do OTP do efcsys-skills.
- Shard reiniciar em 503: o app não tem verificação de saúde configurada na Shard; nada muda.
