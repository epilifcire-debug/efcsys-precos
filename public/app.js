// Preços · EFCsys — app (tela). Script clássico com defer: as funções continuam globais.
const VERSAO = "v1.6.0";
const CACHE_LOCAL = "efcsys-precos:copia";

let estado = null;          // dados vindos do servidor
let somenteLeitura = false; // sem internet: mostra a última cópia
let aba = "calc";
let calc = null;
let calcAnterior = null; // último resultado mostrado, para acender só o valor que mudou

/* ---------- utilitários ---------- */
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^\w-]/g, "");
const hojeISO = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const custoInfra = () => estado.custos.reduce((s, c) => s + num(c.valor), 0);
const $ = (s) => document.querySelector(s);

/* Máscaras: CPF 000.000.000-00 · CNPJ 00.000.000/0000-00 · telefone (00)00000-0000 */
function maskDoc(v) {
  const d = String(v ?? "").replace(/\D/g, "").slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
  }
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3/$4").replace(/\/(\d{4})(\d{1,2})$/, "/$1-$2");
}
function maskTel(v) {
  const d = String(v ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)})${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)})${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)})${d.slice(2, 7)}-${d.slice(7)}`;
}
// Aplica a máscara enquanto digita em qualquer campo marcado com data-mask.
document.addEventListener("input", (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || !el.dataset.mask) return;
  const fim = el.selectionStart === el.value.length;
  el.value = el.dataset.mask === "doc" ? maskDoc(el.value) : maskTel(el.value);
  if (fim) el.setSelectionRange(el.value.length, el.value.length);
});
function aviso(t) { const el = $("#toast"); el.textContent = t; el.classList.add("show"); clearTimeout(aviso.t); aviso.t = setTimeout(() => el.classList.remove("show"), 2600); }
function assinatura() {
  return `<p class="sign"><a href="https://www.efcsys.com" target="_blank" rel="noopener">by: efcsys</a><span class="ver">${VERSAO}</span></p>`;
}

async function api(metodo, caminho, corpo, extra = {}) {
  if (somenteLeitura && metodo !== "GET") { aviso("Sem internet: edições estão desativadas."); throw new Error("offline"); }
  const opts = { method: metodo, headers: { "x-precos": "1", ...extra }, credentials: "same-origin" };
  if (corpo instanceof Blob) opts.body = corpo;
  else if (corpo !== undefined) { opts.body = JSON.stringify(corpo); opts.headers["content-type"] = "application/json"; }
  const r = await fetch(caminho, opts);
  if (r.status === 401) { telaLogin(); throw new Error("401"); }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) { aviso(dados.erro || "Não foi possível salvar."); throw new Error(dados.erro || String(r.status)); }
  return dados;
}
async function recarregar() {
  estado = await api("GET", "/api/estado");
  somenteLeitura = false;
  try { localStorage.setItem(CACHE_LOCAL, JSON.stringify({ ...estado, salvoEm: new Date().toISOString() })); } catch {}
  render();
}

/* ---------- login ---------- */
// Animação própria do Preços: "etiqueta" (public/etiqueta.js) na troca do card, depois do login e na abertura já logado.
let transicoes = null;
const carregarTransicoes = () => (transicoes ||= import("./etiqueta.js").catch(() => null));
// Abertura já logado: a camada #abertura do index.html se abre no painel. Login, erro ou falha tiram sem animar.
function abrirAbertura(anima = true) {
  if (!document.getElementById("abertura")) return;
  carregarTransicoes().then((t) => (t ? t.abrirApp({ anima }) : document.getElementById("abertura")?.remove()))
    .catch(() => document.getElementById("abertura")?.remove());
}
const tirarAbertura = () => document.getElementById("abertura")?.remove();
addEventListener("error", tirarAbertura);
addEventListener("unhandledrejection", tirarAbertura);

function cardEntrar(msg) {
  return `
      <img src="icons/logo-256.png" alt="" width="64" height="64" class="logo-card" />
      <h2 style="margin-top:10px">Preços · EFCsys</h2>
      <p class="small muted">Entre com seu usuário ou e-mail.</p>
      <label for="l-login" style="text-align:left">Usuário ou e-mail</label>
      <input id="l-login" name="login" autocomplete="username" autocapitalize="none" required />
      <label for="l-senha" style="text-align:left">Senha</label>
      <input id="l-senha" name="senha" type="password" autocomplete="current-password" required />
      <p class="small" id="l-erro" style="color:var(--danger);min-height:18px;margin:8px 0 0">${esc(msg || "")}</p>
      <div class="actions" style="justify-content:center"><button class="primary" type="submit" id="l-btn">Entrar</button></div>
      <p class="small" style="margin:10px 0 0"><button type="button" class="link-btn" id="l-esqueci">Esqueceu a senha?</button></p>
      ${assinatura()}`;
}
function cabecalhoCard(titulo) {
  return `<img src="icons/logo-256.png" alt="" width="64" height="64" class="logo-card" />
      <h2 style="margin-top:10px">${titulo}</h2>`;
}
function cardRecuperar() {
  return `
      ${cabecalhoCard("Criar senha nova")}
      <p class="small muted">Digite seu usuário ou e-mail. Um código de 6 números vai para o e-mail cadastrado.</p>
      <label for="r-login" style="text-align:left">Usuário ou e-mail</label>
      <input id="r-login" name="login" autocomplete="username" autocapitalize="none" required value="${esc(loginRecuperacao)}" />
      <p class="small" id="r-erro" style="color:var(--danger);min-height:18px;margin:8px 0 0"></p>
      <div class="actions" style="justify-content:center"><button class="primary" type="submit" id="r-btn" style="min-width:150px">Enviar código</button></div>
      <p class="small" style="margin:10px 0 0"><button type="button" class="link-btn" id="l-voltar">Voltar para entrar</button></p>
      <details class="small muted" style="text-align:left;margin-top:8px"><summary style="cursor:pointer">Sem acesso ao e-mail?</summary>
        <p style="margin:8px 0 0">No seu PC, rode <code>node scripts/gerar-senha.js "senha nova"</code>, troque o <code>ADMIN_SENHA_HASH</code> no painel da Shard e reinicie o app. Essa senha passa a valer no lugar da criada pelo código.</p>
      </details>
      ${assinatura()}`;
}
function cardCodigo() {
  return `
      ${cabecalhoCard("Digite o código")}
      <p class="small muted" id="o-info">Se a conta tiver e-mail cadastrado, o código chega em instantes. Olhe também o spam.</p>
      <div id="o-otp"></div>
      <p class="small" id="o-erro" role="alert" style="color:var(--danger);min-height:18px;margin:6px 0 0"></p>
      <div id="o-nova" hidden style="text-align:left">
        <label for="o-senha">Senha nova</label>
        <input id="o-senha" type="password" autocomplete="new-password" minlength="8" />
        <label for="o-senha2">Confirmar senha nova</label>
        <input id="o-senha2" type="password" autocomplete="new-password" minlength="8" />
        <p class="small muted" style="margin:6px 0 0">Pelo menos 8 caracteres. Os outros aparelhos saem da conta.</p>
        <div class="actions" style="justify-content:center"><button class="primary" type="submit" id="o-btn" style="min-width:170px">Salvar e entrar</button></div>
      </div>
      <p class="small" style="margin:10px 0 0;display:flex;justify-content:center;gap:18px;flex-wrap:wrap">
        <button type="button" class="link-btn" id="o-reenviar">Reenviar código</button>
        <button type="button" class="link-btn" id="l-voltar">Voltar para entrar</button>
      </p>
      ${assinatura()}`;
}

// Código de 6 números: o input de verdade fica por cima das caixas (colar, teclado numérico e o preenchimento automático funcionam).
// Estados: digitando | conferindo | erro | ok. Versão sem React do CodigoOtp.jsx do efcsys-skills.
const VISTO = [[-34, 2], [-22, 13], [-10, 24], [6, 9], [22, -6], [38, -22]];
function montarOtp(el, aoCompletar) {
  el.className = "otp otp--entrada otp--digitando";
  el.innerHTML = `<input class="otp-input" aria-label="Código de 6 números" inputmode="numeric" autocomplete="one-time-code" maxlength="6" />`
    + Array.from({ length: 6 }, () => `<div class="otp-caixa" aria-hidden="true"></div>`).join("")
    + `<svg class="otp-visto" viewBox="0 0 92 64" aria-hidden="true"><path d="M12 34 L36 56 L84 10" /></svg>`;
  const inp = el.querySelector("input"), caixas = [...el.querySelectorAll(".otp-caixa")];
  const passo = innerWidth <= 360 ? 44 : 48; // caixa + espaço, igual ao CSS
  caixas.forEach((c, i) => { const [x, y] = VISTO[i]; c.style.setProperty("--i", i); c.style.setProperty("--dx", `${x - (i - 2.5) * passo}px`); c.style.setProperty("--dy", `${y}px`); });
  let estado = "digitando";
  const pintar = () => caixas.forEach((c, i) => {
    const d = inp.value[i] || "";
    if (c.dataset.d !== d) { c.dataset.d = d; c.innerHTML = d ? `<span class="otp-digito">${d}</span>` : ""; }
    c.classList.toggle("ativa", estado === "digitando" && i === Math.min(inp.value.length, 5));
  });
  function definir(e) {
    estado = e;
    el.classList.remove("otp--digitando", "otp--conferindo", "otp--erro", "otp--ok");
    void el.offsetWidth; // reinicia a animação (tremer de novo a cada erro)
    el.classList.add(`otp--${e}`);
    inp.disabled = e === "conferindo" || e === "ok";
    if (e === "erro") { inp.focus(); setTimeout(() => { if (estado === "erro") { inp.value = ""; pintar(); } }, 600); }
    if (e === "digitando") { inp.value = ""; inp.focus(); }
    pintar();
  }
  inp.addEventListener("input", () => {
    inp.value = inp.value.replace(/\D/g, "").slice(0, 6);
    if (estado === "erro") { estado = "digitando"; el.classList.replace("otp--erro", "otp--digitando"); }
    pintar();
    if (inp.value.length === 6) aoCompletar(inp.value);
  });
  el.addEventListener("click", () => inp.focus());
  setTimeout(() => el.classList.remove("otp--entrada"), 800);
  inp.focus(); pintar();
  return { definir };
}

const reduzMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let loginRecuperacao = "";
async function postSenha(caminho, corpo) {
  try {
    const r = await fetch(`/api/senha/${caminho}`, { method: "POST", headers: { "content-type": "application/json", "x-precos": "1" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, ...d } : { ok: false, erro: d.erro || "Não foi possível continuar. Tente de novo." };
  } catch { return { ok: false, erro: "Sem internet. Conecte-se e tente de novo." }; }
}

// Login certo (ou senha nova salva): a transição cobre a tela, o painel carrega por baixo e ela recua já no painel.
async function entrarNoPainel(btn) {
  const abrir = () => recarregar().catch((err) => { if (err.message !== "401") telaErro("O painel não abriu.", err); });
  const t = await carregarTransicoes();
  if (t) await t.tela(abrir);
  else await abrir();
}

function telaLogin(msg) {
  tirarAbertura();
  document.getElementById("app").innerHTML = `<div class="lock"><form class="card login-card" id="f-login" novalidate></form></div>`;
  montarCard("entrar", msg);
  carregarTransicoes();
  // a página recarregou no meio da segunda etapa (ex.: voltou do autenticador): continua de onde parou
  fetch("/api/etapa", { cache: "no-store" }).then((r) => r.json()).then((d) => { if (d.etapa) montarCard(d.etapa === "codigo" ? "etapa" : "cadastrar"); }).catch(() => {});
}

/* ---------- duas etapas (Google Authenticator) ---------- */
async function post2fa(caminho, corpo) {
  try {
    const r = await fetch(caminho, { method: "POST", headers: { "content-type": "application/json", "x-precos": "1" }, body: JSON.stringify(corpo || {}) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, ...d } : { ok: false, erro: d.erro || "Não foi possível continuar. Tente de novo." };
  } catch { return { ok: false, erro: "Sem internet. Conecte-se e tente de novo." }; }
}
function cardEtapa() {
  return `
      ${cabecalhoCard("Duas etapas")}
      <p class="small muted" id="e-info">Abra o Google Authenticator e digite o código de 6 números do Preços EFCsys.</p>
      <div id="e-otp"></div>
      <div id="e-reserva" hidden style="text-align:left">
        <label for="e-cod">Código de reserva</label>
        <input id="e-cod" class="campo-reserva" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="11" placeholder="XXXXX-XXXXX" />
        <div class="actions" style="justify-content:center"><button class="primary" type="submit" id="e-btn">Entrar</button></div>
      </div>
      <p class="small" id="e-erro" role="alert" style="color:var(--danger);min-height:18px;margin:6px 0 0"></p>
      <p class="small" style="margin:10px 0 0;display:flex;justify-content:center;gap:18px;flex-wrap:wrap">
        <button type="button" class="link-btn" id="e-trocar">Perdeu o celular? Usar código de reserva</button>
        <button type="button" class="link-btn" id="l-voltar">Voltar para entrar</button>
      </p>
      ${assinatura()}`;
}
function montarEtapa(form) {
  const erro = (t) => { $("#e-erro").textContent = t || ""; };
  let reserva = false;
  const enviar = async (codigo, onErro) => {
    const r = await post2fa("/api/etapa/confirmar", { codigo });
    if (!r.ok) { onErro(); erro(r.erro); return false; }
    return true;
  };
  const otp = montarOtp($("#e-otp"), async (v) => {
    erro(""); otp.definir("conferindo");
    if (!(await enviar(v, () => otp.definir("erro")))) return;
    otp.definir("ok");
    setTimeout(() => entrarNoPainel($("#e-otp")), reduzMovimento() ? 0 : 1500);
  });
  $("#e-trocar").onclick = () => {
    reserva = !reserva; erro("");
    $("#e-otp").hidden = reserva; $("#e-reserva").hidden = !reserva;
    $("#e-info").textContent = reserva ? "Digite um dos códigos de reserva que você guardou. Cada um vale uma vez." : "Abra o Google Authenticator e digite o código de 6 números do Preços EFCsys.";
    $("#e-trocar").textContent = reserva ? "Usar o código do autenticador" : "Perdeu o celular? Usar código de reserva";
    if (reserva) $("#e-cod").focus(); else otp.definir("digitando");
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!reserva) return;
    const v = $("#e-cod").value.trim();
    if (v.replace(/[^a-z0-9]/gi, "").length !== 10) return erro("O código de reserva tem 10 letras e números.");
    const btn = $("#e-btn"); btn.disabled = true; btn.textContent = "Conferindo…";
    if (await enviar(v, () => { btn.disabled = false; btn.textContent = "Entrar"; $("#e-cod").value = ""; })) await entrarNoPainel(btn);
  };
}
function cardCadastrar() {
  return `
      ${cabecalhoCard("Proteja sua conta")}
      <p class="small muted">Você entra com a senha e com o código do Google Authenticator. Cadastre o celular agora: leva um minuto.</p>
      <div id="c-area"><p class="small muted">Preparando o QR…</p></div>
      <p class="small" style="margin:10px 0 0"><button type="button" class="link-btn" id="l-voltar">Voltar para entrar</button></p>
      ${assinatura()}`;
}
/** Cadastro do celular: QR, primeiro código (6 caixas) e códigos de reserva. `credenciais` vem do Perfil (senha e código atual). */
async function montarCadastro(form, credenciais, aoFim) {
  const area = form.querySelector("#c-area");
  const r = await post2fa("/api/duas-etapas/iniciar", credenciais || {});
  if (!r.ok) { area.innerHTML = `<p class="small" role="alert" style="color:var(--danger)">${esc(r.erro)}</p>`; return; }
  area.innerHTML = `
    <ol class="passos-2fa"><li>Instale o <b>Google Authenticator</b>.</li><li>Toque em <b>+</b> e leia o QR. No próprio celular, use “Abrir no autenticador”.</li><li>Digite o código que aparecer.</li></ol>
    <div class="qr-2fa" role="img" aria-label="QR para o Google Authenticator">${r.svg}</div>
    <a class="btn" href="${esc(r.endereco)}" style="display:flex;justify-content:center">Abrir no autenticador</a>
    <button type="button" class="chave-2fa" id="c-chave" aria-label="Copiar a chave para digitar no autenticador"><span>${esc(r.chave.replace(/(.{4})/g, "$1 ").trim())}</span><span id="c-copiou">Copiar</span></button>
    <p class="small muted" style="margin:12px 0 4px">Código do autenticador</p>
    <div id="c-otp"></div>
    <p class="small" id="c-erro" role="alert" style="color:var(--danger);min-height:18px;margin:6px 0 0"></p>`;
  form.querySelector("#c-chave").onclick = () => navigator.clipboard?.writeText(r.chave).then(() => (form.querySelector("#c-copiou").textContent = "Copiada"));
  const erro = (t) => { form.querySelector("#c-erro").textContent = t || ""; };
  const otp = montarOtp(form.querySelector("#c-otp"), async (v) => {
    erro(""); otp.definir("conferindo");
    const a = await post2fa("/api/duas-etapas/ativar", { codigo: v });
    if (!a.ok) { otp.definir("erro"); erro(a.erro); return; }
    otp.definir("ok");
    setTimeout(() => mostrarReserva(area, a.reserva, aoFim), reduzMovimento() ? 0 : 1500);
  });
}
function mostrarReserva(area, codigos, aoFim) {
  area.innerHTML = `
    <p class="small muted" style="text-align:left">Guarde estes códigos de reserva fora do celular (papel ou gerenciador de senhas). Cada um entra uma vez, se você perder o celular. <b>Eles não aparecem de novo.</b></p>
    <ol class="reserva-2fa">${codigos.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
    <div class="actions" style="justify-content:center"><button type="button" id="r-copiar">Copiar os códigos</button><button type="button" class="primary" id="r-fim">Já guardei, continuar</button></div>`;
  area.querySelector("#r-copiar").onclick = (e) => navigator.clipboard?.writeText(codigos.join("\n")).then(() => (e.target.textContent = "Copiados"));
  area.querySelector("#r-fim").onclick = (e) => aoFim(e.target);
}

function montarCard(modo, msg) {
  const form = $("#f-login");
  form.innerHTML = { entrar: cardEntrar, recuperar: cardRecuperar, codigo: cardCodigo, etapa: cardEtapa, cadastrar: cardCadastrar }[modo](msg);
  $("#l-voltar")?.addEventListener("click", (e) => trocarCard("entrar", e));
  if (modo === "recuperar") return montarRecuperar(form);
  if (modo === "codigo") return montarCodigo(form);
  if (modo === "etapa") return montarEtapa(form);
  if (modo === "cadastrar") { form.onsubmit = (e) => e.preventDefault(); return montarCadastro(form, null, (b) => entrarNoPainel(b)); }
  $("#l-esqueci").onclick = (e) => trocarCard("recuperar", e);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const login = $("#l-login").value.trim(), senha = $("#l-senha").value;
    if (!login || !senha) { $("#l-erro").textContent = "Preencha usuário e senha."; return; }
    const btn = $("#l-btn");
    btn.disabled = true; btn.textContent = "Entrando…";
    try {
      const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json", "x-precos": "1" }, body: JSON.stringify({ login, senha, etapas: true }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro || "Não foi possível entrar.");
      if (d.etapa) return trocarCard(d.etapa === "codigo" ? "etapa" : "cadastrar", e.submitter || btn); // falta o código do Google Authenticator (ou cadastrar o celular)
    } catch (err) {
      $("#l-erro").textContent = err.message === "Failed to fetch" ? "Sem internet para entrar." : err.message;
      btn.disabled = false; btn.textContent = "Entrar";
      return;
    }
    await entrarNoPainel(btn);
  };
}

function montarRecuperar(form) {
  form.onsubmit = async (e) => {
    e.preventDefault();
    const login = $("#r-login").value.trim();
    if (!login) { $("#r-erro").textContent = "Digite seu usuário ou e-mail."; return; }
    const btn = $("#r-btn");
    btn.disabled = true; btn.textContent = "Enviando…";
    const r = await postSenha("pedir", { login });
    if (!r.ok) { $("#r-erro").textContent = r.erro; btn.disabled = false; btn.textContent = "Enviar código"; return; }
    loginRecuperacao = login;
    trocarCard("codigo", e.submitter || btn);
  };
}

function montarCodigo(form) {
  let codigo = "", liberado = false;
  const erro = (t) => { $("#o-erro").textContent = t || ""; };
  const otp = montarOtp($("#o-otp"), async (v) => {
    erro(""); otp.definir("conferindo");
    const r = await postSenha("verificar", { codigo: v });
    if (!r.ok) { otp.definir("erro"); erro(r.erro); return; }
    codigo = v; otp.definir("ok");
    setTimeout(() => {
      liberado = true;
      const nova = $("#o-nova"); nova.hidden = false; nova.classList.add("otp-libera");
      $("#f-login h2").textContent = "Crie a senha nova";
      $("#o-info").textContent = "Código certo. Agora escolha a senha nova.";
      $("#o-senha").focus();
    }, reduzMovimento() ? 0 : 1650);
  });
  const reenviar = $("#o-reenviar");
  const esperar = (seg) => { reenviar.disabled = true; setTimeout(() => (reenviar.disabled = false), seg * 1000); };
  esperar(30);
  reenviar.onclick = async () => {
    esperar(30); erro("");
    const r = await postSenha("pedir", { login: loginRecuperacao });
    if (!r.ok) return erro(r.erro);
    codigo = ""; liberado = false; $("#o-nova").hidden = true; otp.definir("digitando");
    $("#o-info").textContent = "Pedimos um código novo. O anterior deixou de valer. Olhe também o spam.";
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!liberado) return;
    const s1 = $("#o-senha").value, s2 = $("#o-senha2").value;
    if (s1.length < 8) return erro("A senha precisa ter pelo menos 8 caracteres.");
    if (s1 !== s2) return erro("As duas senhas não são iguais.");
    const btn = $("#o-btn");
    btn.disabled = true; btn.textContent = "Salvando…"; erro("");
    const r = await postSenha("confirmar", { codigo, senha: s1 });
    if (!r.ok) { erro(r.erro); btn.disabled = false; btn.textContent = "Salvar e entrar"; return; }
    loginRecuperacao = "";
    if (r.etapa) return trocarCard(r.etapa === "codigo" ? "etapa" : "cadastrar", btn); // senha nova não pula o código do autenticador
    await entrarNoPainel(btn);
  };
}

async function trocarCard(modo, e) {
  const t = await carregarTransicoes();
  const card = $("#f-login");
  const foco = { entrar: "#l-login", recuperar: "#r-login", codigo: null, etapa: null, cadastrar: null };
  const trocar = () => { montarCard(modo); if (foco[modo]) card.querySelector(foco[modo])?.focus(); };
  if (t) t.trocaCard(card, { onMeio: trocar });
  else trocar();
}

// Erro ao carregar (servidor respondeu com erro ou o painel não montou): etiqueta do app, tentar de novo e detalhe recolhido.
const ETIQUETA = (texto, balanca = false) => `<svg class="etiqueta${balanca ? " balanca" : ""}" viewBox="0 0 200 110" aria-hidden="true">
  <path d="M38 6h150a8 8 0 0 1 8 8v82a8 8 0 0 1-8 8H38L6 55z" fill="#121821" stroke="#06B6D4" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="36" cy="55" r="8" fill="#0B0F14" stroke="#06B6D4" stroke-width="3"/>
  <path d="M36 47 C 26 30, 14 22, 2 20" fill="none" stroke="#8B98A9" stroke-width="2" stroke-linecap="round"/>
  <text x="118" y="68" text-anchor="middle" font-family="system-ui, sans-serif" font-size="34" font-weight="700" fill="#E8EEF5">${texto}</text>
</svg>`;
function telaErro(titulo, err) {
  tirarAbertura();
  const temCopia = (() => { try { return Boolean(JSON.parse(localStorage.getItem(CACHE_LOCAL) || "null")?.tipos); } catch { return false; } })();
  const detalhe = `${VERSAO} · ${new Date().toISOString()} · ${err?.message || err || "erro desconhecido"}`;
  document.getElementById("app").innerHTML = `<main class="tela-erro"><div class="card">
    <div class="marca"><img src="icons/logo-256.png" alt="" width="26" height="26" />Preços · EFCsys</div>
    ${ETIQUETA("R$ ?")}
    <h1>${esc(titulo)}</h1>
    <p>O servidor não respondeu como devia. Tente de novo em instantes${temCopia ? " ou abra a última cópia salva" : ""}.</p>
    <div class="actions" style="justify-content:center">
      <button class="primary" type="button" id="e-tentar">Tentar de novo</button>
      ${temCopia ? `<button type="button" id="e-copia">Abrir última cópia</button>` : ""}
    </div>
    <details><summary>Detalhes para o suporte</summary><pre>${esc(detalhe)}</pre>
      <button type="button" class="link-btn" id="e-copiar">Copiar detalhes</button></details>
    ${assinatura()}
  </div></main>`;
  $("#e-tentar").onclick = (e) => { e.target.disabled = true; e.target.textContent = "Tentando…"; iniciar(); };
  $("#e-copia")?.addEventListener("click", () => { estado = JSON.parse(localStorage.getItem(CACHE_LOCAL)); somenteLeitura = true; render(); });
  $("#e-copiar").onclick = () => navigator.clipboard?.writeText(detalhe).then(() => aviso("Detalhes copiados."), () => {});
}

async function iniciar() {
  let s;
  try {
    const parar = new AbortController(), prazo = setTimeout(() => parar.abort(), 8000);
    const r = await fetch("/api/sessao", { credentials: "same-origin", cache: "no-store", signal: parar.signal }).finally(() => clearTimeout(prazo));
    if (!r.ok) return telaErro("Não foi possível abrir o Preços.", `sessão ${r.status}`);
    s = await r.json();
  } catch {
    // Sem internet: usa a última cópia salva neste aparelho (só leitura).
    try {
      const copia = JSON.parse(localStorage.getItem(CACHE_LOCAL) || "null");
      if (copia?.tipos) { estado = copia; somenteLeitura = true; render(); return; }
    } catch {}
    return telaLogin("Sem internet. Conecte-se para entrar a primeira vez.");
  }
  if (!s.logado) return telaLogin();
  try { await recarregar(); }
  catch (err) { if (err.message !== "401") telaErro("O painel não abriu.", err); }
}

/* ---------- ícones ---------- */
const ICONES = {
  calc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2M8 18h2M12 18h4"/></svg>',
  tabela: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/></svg>',
  clientes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6M16 5.5a3 3 0 0 1 0 5.6M17.5 14.6c1.6.6 2.6 2 3 4.4"/></svg>',
  contratos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h4"/></svg>',
  ajustes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
};

/* ---------- render ---------- */
const TITULOS = {
  calc: ["Calculadora", "Monte o preço de um projeto"],
  tabela: ["Tabela de preços", "Valores de referência por tipo de projeto"],
  clientes: ["Clientes", "O que você cobrou de cada um"],
  contratos: ["Contratos", "Gere o PDF e assine pelo gov.br"],
  ajustes: ["Ajustes", "Valor-hora, seus dados e custos"],
};
const ABAS = [["calc", "Calcular"], ["tabela", "Tabela"], ["clientes", "Clientes"], ["contratos", "Contratos"], ["ajustes", "Ajustes"]];
let abaMostrada = null; // trocou de aba: os cards entram em cascata e o marcador desliza (salvar não reanima)
function render() {
  const [t, s] = TITULOS[aba];
  const idx = ABAS.findIndex(([k]) => k === aba), antes = ABAS.findIndex(([k]) => k === abaMostrada);
  const trocou = abaMostrada !== aba;
  abaMostrada = aba;
  const views = { calc: viewCalc, tabela: viewTabela, clientes: viewClientes, contratos: viewContratos, ajustes: viewAjustes };
  document.getElementById("app").innerHTML = `
    <div class="wrap">
      ${somenteLeitura ? `<div class="card small" style="border-color:var(--warn)">Sem internet: mostrando a última cópia${estado.salvoEm ? ` (${new Date(estado.salvoEm).toLocaleString("pt-BR")})` : ""}. Edições ficam desativadas.</div>` : ""}
      <header class="top"><img class="simbolo" src="icons/logo-256.png" alt="" width="36" height="36" /><div><h1>${t}</h1><p>${s}</p></div></header>
      <section class="${trocou ? "entra" : ""}">${views[aba]()}</section>
      ${assinatura()}
    </div>
    <nav class="tabs" role="tablist" aria-label="Seções" style="--pos:${antes < 0 ? idx : antes}">
      ${ABAS
        .map(([k, l]) => `<button role="tab" aria-selected="${aba === k}" data-aba="${k}">${ICONES[k]}<span>${l}</span></button>`).join("")}
    </nav>`;
  document.querySelectorAll("[data-aba]").forEach((b) => (b.onclick = () => { aba = b.dataset.aba; render(); scrollTo(0, 0); }));
  if (antes !== idx) requestAnimationFrame(() => document.querySelector("nav.tabs")?.style.setProperty("--pos", idx));
  ligar();
  abrirAbertura();
}

/* ---------- calculadora ---------- */
function calcPadrao(tipoId) {
  const tp = estado.tipos.find((x) => x.id === tipoId) || estado.tipos[0];
  return { tipo: tp?.id, horas: Math.round(((tp?.horasMin || 0) + (tp?.horasMax || 0)) / 2), hora: estado.config.horaPadrao,
    desconto: 0, suporte: estado.config.horasSuporteMes, infra: custoInfra(), extras: 0 };
}
function resultado(c) {
  const dev = num(c.horas) * num(c.hora) + num(c.extras);
  const comDesconto = dev * (1 - num(c.desconto) / 100);
  const mensal = num(c.infra) + num(c.suporte) * num(c.hora);
  return { dev, comDesconto, mensal, ano: comDesconto + mensal * 12 };
}
function viewCalc() {
  if (!estado.tipos.length) return `<div class="card empty">${ETIQUETA("R$ 0", true)}<p>Cadastre um tipo de projeto na aba Tabela.</p></div>`;
  calc = calc || calcPadrao(estado.tipos[0].id);
  const tp = estado.tipos.find((x) => x.id === calc.tipo) || estado.tipos[0];
  const r = resultado(calc);
  const ac = (k) => (calcAnterior && Math.round(calcAnterior[k]) !== Math.round(r[k]) ? " mudou" : "");
  const classes = { dev: ac("dev"), comDesconto: ac("comDesconto"), mensal: ac("mensal"), ano: ac("ano") };
  calcAnterior = r;
  return `
    <div class="card">
      <label for="c-tipo">Tipo de projeto</label>
      <select id="c-tipo">${estado.tipos.map((x) => `<option value="${x.id}" ${x.id === tp.id ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select>
      <p class="small muted" style="margin:6px 0 0">${esc(tp.inclui)} · referência: ${tp.horasMin}–${tp.horasMax} h, mensal ${brl(tp.mensalMin)}–${brl(tp.mensalMax)}</p>
      <div class="row">
        <div><label for="c-horas">Horas de trabalho</label><input id="c-horas" type="number" min="0" inputmode="numeric" value="${calc.horas}" /></div>
        <div><label for="c-hora">Valor-hora (R$)</label><input id="c-hora" type="number" min="0" inputmode="numeric" value="${calc.hora}" /></div>
      </div>
      <div class="row">
        <div><label for="c-extras">Extras fixos (R$)</label><input id="c-extras" type="number" min="0" inputmode="numeric" value="${calc.extras}" /></div>
        <div><label for="c-desc">Desconto (%)</label><input id="c-desc" type="number" min="0" max="100" inputmode="numeric" value="${calc.desconto}" /></div>
      </div>
      <div class="actions"><button type="button" id="c-primeiro" class="ghost">Desconto de primeiro cliente (${estado.config.descontoPrimeiro}%)</button></div>
    </div>
    <div class="card">
      <h2>Mensalidade</h2>
      <div class="row">
        <div><label for="c-infra">Custo de hospedagem/mês (R$)</label><input id="c-infra" type="number" min="0" inputmode="numeric" value="${calc.infra}" /></div>
        <div><label for="c-sup">Horas de suporte/mês</label><input id="c-sup" type="number" min="0" inputmode="numeric" value="${calc.suporte}" /></div>
      </div>
      <p class="small muted" style="margin:8px 0 0">Mensalidade = hospedagem + horas de suporte × valor-hora.</p>
    </div>
    <div class="result calc-result" aria-live="polite">
      <div class="stat hl destaque${classes.comDesconto}"><span>Desenvolvimento a cobrar</span><strong>${brl(r.comDesconto)}</strong></div>
      <div class="stat hl destaque${classes.mensal}"><span>Mensalidade sugerida</span><strong>${brl(r.mensal)}</strong></div>
      <div class="stat${classes.dev}"><span>Desenvolvimento (cheio)</span><strong>${brl(r.dev)}</strong></div>
      <div class="stat${classes.ano}"><span>Total no 1º ano</span><strong>${brl(r.ano)}</strong></div>
    </div>
    <div class="actions">
      <button type="button" class="primary" id="c-contrato">Gerar contrato</button>
      <button type="button" id="c-copiar">Copiar resumo</button>
      <button type="button" id="c-salvar-cliente">Salvar como cliente</button>
      <button type="button" class="ghost" id="c-limpar">Recomeçar</button>
    </div>`;
}

/* ---------- tabela ---------- */
const faixaDev = (tp) => `${brl(tp.horasMin * estado.config.horaMin)} – ${brl(tp.horasMax * estado.config.horaMax)}`;
function viewTabela() {
  return `
    <p class="small muted" style="margin:0 0 10px">Valor-hora de referência: ${brl(estado.config.horaMin)} a ${brl(estado.config.horaMax)} (júnior). Desenvolvimento = horas × valor-hora.</p>
    <div class="list">
      ${estado.tipos.map((tp) => `
        <article class="item">
          <div class="item-top"><div><h3>${esc(tp.nome)}</h3><p>${esc(tp.exemplo)}</p></div>
            <button class="ghost" data-edit-tipo="${tp.id}" aria-label="Editar ${esc(tp.nome)}">Editar</button></div>
          <div class="kv">
            <div><span>Desenvolvimento</span><b>${faixaDev(tp)}</b></div>
            <div><span>Horas</span><b>${tp.horasMin}–${tp.horasMax} h</b></div>
            <div><span>Mensalidade</span><b>${tp.mensalMax ? `${brl(tp.mensalMin)}–${brl(tp.mensalMax)}` : "—"}</b></div>
          </div>
          <p class="small" style="margin-top:10px">${esc(tp.inclui)}</p>
          <div class="actions"><button data-calc-tipo="${tp.id}">Calcular este</button></div>
        </article>`).join("")}
    </div>
    <div class="actions"><button class="primary" id="t-novo">Novo tipo de projeto</button></div>`;
}

/* ---------- clientes ---------- */
const STATUS = { negociando: ["Em negociação", "warn"], fechado: ["Fechado", "ok"], encerrado: ["Encerrado", ""] };
function viewClientes() {
  const ativos = estado.clientes.filter((c) => c.status === "fechado");
  const mrr = ativos.reduce((s, c) => s + num(c.mensal), 0);
  return `
    <div class="result" style="margin-top:0;margin-bottom:12px">
      <div class="stat hl"><span>Mensalidades ativas</span><strong>${brl(mrr)}</strong></div>
      <div class="stat"><span>Clientes fechados</span><strong>${ativos.length}</strong></div>
    </div>
    ${estado.clientes.length ? `<div class="list">${estado.clientes.map((c) => {
      const tp = estado.tipos.find((x) => x.id === c.tipo);
      const [st, cls] = STATUS[c.status] || STATUS.negociando;
      return `<article class="item">
        <div class="item-top"><div><h3>${esc(c.nome)}</h3><p>${esc(tp?.nome || "Outro")}</p></div><span class="pill ${cls}">${st}</span></div>
        <div class="kv">
          <div><span>Desenvolvimento</span><b>${brl(c.dev)}</b></div>
          <div><span>Mensalidade</span><b>${brl(c.mensal)}</b></div>
          <div><span>1º ano</span><b>${brl(num(c.dev) + num(c.mensal) * 12)}</b></div>
        </div>
        ${c.obs ? `<p class="small" style="margin-top:10px">${esc(c.obs)}</p>` : ""}
        <div class="actions"><button class="ghost" data-edit-cliente="${c.id}">Editar</button><button data-contrato-cliente="${c.id}">Gerar contrato</button></div>
      </article>`; }).join("")}</div>`
      : `<div class="card empty">${ETIQUETA("R$ 0", true)}<p>Nenhum cliente ainda. O primeiro preço fechado aparece aqui.</p></div>`}
    <div class="actions"><button class="primary" id="cl-novo">Novo cliente</button></div>`;
}

/* ---------- contratos ---------- */
const ST_CONTRATO = { rascunho: ["Rascunho", ""], enviado: ["Aguardando assinatura", "warn"], assinado: ["Assinado", "ok"], cancelado: ["Cancelado", ""] };
function linkWhatsapp(tel, msg) {
  let d = String(tel || "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  if (d.length < 12) return null;
  return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
}
function viewContratos() {
  const faltaDados = !estado.config.contratado?.nome || !estado.config.contratado?.documento;
  return `
    ${faltaDados ? `<div class="card small" style="border-color:var(--warn)">Preencha seus dados (nome e CPF) em <b>Ajustes</b> antes de gerar contratos.</div>` : ""}
    <details class="card small"><summary style="cursor:pointer;font-weight:600">Como assinar pelo gov.br</summary>
      <ol style="margin:10px 0 0;padding-left:18px;line-height:1.7">
        <li>Baixe o PDF do contrato.</li>
        <li>Assine no <a href="https://assinador.iti.br" target="_blank" rel="noopener" style="color:var(--accent)">Assinador gov.br</a> com sua conta prata ou ouro e baixe o PDF assinado.</li>
        <li>Envie esse PDF ao cliente. Ele assina o mesmo arquivo no gov.br e te devolve.</li>
        <li>Suba aqui o PDF com as duas assinaturas: o contrato fica como Assinado.</li>
      </ol>
      <p class="muted" style="margin:8px 0 0">Modelo de referência. Revise com um advogado antes de usar.</p>
    </details>
    ${estado.contratos.length ? `<div class="list">${estado.contratos.map((k) => {
      const d = k.dados || {};
      const [st, cls] = ST_CONTRATO[k.status] || ST_CONTRATO.rascunho;
      const aberto = k.status !== "assinado" && k.status !== "cancelado";
      const cliente = estado.clientes.find((c) => c.id === k.clienteId);
      const zap = linkWhatsapp(d.contratante?.telefone || cliente?.telefone,
        `Olá! Segue o contrato do ${d.projeto?.nome || "projeto"}. Para assinar: abra assinador.iti.br, entre com sua conta gov.br, envie o PDF, assine e me devolva o arquivo assinado.`);
      return `<article class="item${k.status === "assinado" ? " assinado" : ""}">
        ${k.status === "assinado" ? `<span class="carimbo" aria-hidden="true">Assinado</span>` : ""}
        <div class="item-top"><div><h3>Nº ${String(k.numero).padStart(4, "0")} · ${esc(d.contratante?.nome)}</h3><p>${esc(d.projeto?.nome || "")}</p></div><span class="pill ${cls}${k.status === "enviado" ? " pulsa" : ""}">${st}</span></div>
        <div class="kv">
          <div><span>Desenvolvimento</span><b>${d.modelo === "mensal" ? "Só mensal" : brl(d.valores?.dev)}</b></div>
          <div><span>Mensalidade</span><b>${num(d.valores?.mensal) ? brl(d.valores.mensal) : "—"}</b></div>
          <div><span>${k.status === "assinado" ? "Assinado em" : "Data"}</span><b>${new Date(k.assinadoEm || `${d.data || hojeISO()}T12:00:00`).toLocaleDateString("pt-BR")}</b></div>
        </div>
        <div class="actions">
          <a class="btn" href="/api/contratos/${k.id}/pdf" target="_blank" rel="noopener">Baixar PDF</a>
          ${k.temAssinado ? `<a class="btn primary" href="/api/contratos/${k.id}/assinado" target="_blank" rel="noopener">PDF assinado</a>` : ""}
          ${aberto ? `<button data-subir="${k.id}" class="primary">Subir PDF assinado</button>` : ""}
          ${aberto || k.status === "assinado" ? `<details class="mais"><summary class="btn">Mais</summary><div class="menu">
            ${aberto ? `
            <a class="btn" href="https://assinador.iti.br" target="_blank" rel="noopener">Assinar no gov.br</a>
            ${zap ? `<a class="btn" href="${zap}" target="_blank" rel="noopener" data-enviado="${k.id}">Enviar no WhatsApp</a>` : ""}
            <button class="ghost" data-edit-contrato="${k.id}">Editar</button>
            ${k.status === "rascunho" ? `<button class="ghost" data-status="${k.id}" data-valor="enviado">Marcar enviado</button>` : ""}
            <button class="danger" data-excluir-contrato="${k.id}">Excluir</button>` : ""}
            ${k.status === "assinado" ? `<button class="ghost" data-copiar-contrato="${k.id}">Usar como base</button>` : ""}
          </div></details>` : ""}
        </div>
      </article>`; }).join("")}</div>`
      : `<div class="card empty">${ETIQUETA("Nº 1", true)}<p>Nenhum contrato ainda. Gere o primeiro pela calculadora ou por um cliente.</p></div>`}
    <input type="file" id="k-arquivo" accept="application/pdf" hidden />
    <div class="actions"><button class="primary" id="k-novo">Novo contrato</button></div>`;
}

/* ---------- ajustes ---------- */
function viewAjustes() {
  const c = estado.config, eu = c.contratado || {};
  return `
    <form class="card" id="f-config">
      <h2>Seus dados (contratado)</h2>
      <p class="small muted" style="margin-top:0">Aparecem nos contratos. Sem CNPJ, use seu CPF.</p>
      <label for="a-nome">Nome completo</label><input id="a-nome" value="${esc(eu.nome)}" autocomplete="name" />
      <div class="row">
        <div><label for="a-doc">CPF ou CNPJ</label><input id="a-doc" value="${esc(maskDoc(eu.documento))}"  data-mask="doc" inputmode="numeric" placeholder="000.000.000-00 ou 00.000.000/0000-00" maxlength="18" /></div>
        <div><label for="a-tel">Telefone</label><input id="a-tel" value="${esc(maskTel(eu.telefone))}"  data-mask="tel" inputmode="numeric" placeholder="(00)00000-0000" maxlength="14" /></div>
      </div>
      <label for="a-email">E-mail</label><input id="a-email" type="email" value="${esc(eu.email)}" />
      <label for="a-end">Endereço</label><input id="a-end" value="${esc(eu.endereco)}" autocomplete="street-address" />
      <h2 style="margin-top:18px">Valor-hora (júnior)</h2>
      <div class="row3">
        <div><label for="a-min">Mínimo</label><input id="a-min" type="number" min="0" value="${c.horaMin}" /></div>
        <div><label for="a-max">Máximo</label><input id="a-max" type="number" min="0" value="${c.horaMax}" /></div>
        <div><label for="a-pad">Padrão</label><input id="a-pad" type="number" min="0" value="${c.horaPadrao}" /></div>
      </div>
      <div class="row">
        <div><label for="a-desc">Desconto de primeiro cliente (%)</label><input id="a-desc" type="number" min="0" max="100" value="${c.descontoPrimeiro}" /></div>
        <div><label for="a-sup">Horas de suporte/mês</label><input id="a-sup" type="number" min="0" value="${c.horasSuporteMes}" /></div>
      </div>
      <h2 style="margin-top:18px">Padrões do contrato</h2>
      <div class="row3">
        <div><label for="a-venc">Dia de vencimento</label><input id="a-venc" type="number" min="1" max="28" value="${c.diaVencimento}" /></div>
        <div><label for="a-pag">Forma de pagamento</label><input id="a-pag" value="${esc(c.formaPagamento)}" /></div>
        <div><label for="a-foro">Foro (cidade/UF)</label><input id="a-foro" value="${esc(c.cidadeForo)}" /></div>
      </div>
      <div class="actions"><button class="primary" type="submit">Salvar</button></div>
    </form>
    <div class="card">
      <h2>Custos mensais de hospedagem</h2>
      <div class="list">${estado.custos.map((x) => `
        <div class="row" style="grid-template-columns:1fr 110px 44px;align-items:end">
          <div><label for="cu-n-${x.id}">Item</label><input id="cu-n-${x.id}" data-custo-nome="${x.id}" value="${esc(x.nome)}" /></div>
          <div><label for="cu-v-${x.id}">R$/mês</label><input id="cu-v-${x.id}" data-custo-valor="${x.id}" type="number" min="0" value="${x.valor}" /></div>
          <button class="danger" data-custo-del="${x.id}" aria-label="Remover ${esc(x.nome)}">×</button>
        </div>`).join("")}</div>
      <p class="small muted">Total: <span class="money">${brl(custoInfra())}</span>/mês. Entra como padrão na mensalidade da calculadora.</p>
      <div class="actions"><button id="cu-novo">Adicionar custo</button></div>
    </div>
    <div class="card" id="card-2fa">
      <h2>Duas etapas</h2>
      <p class="small muted" id="d2-status" style="margin-top:0">Carregando…</p>
      <div id="d2-area"></div>
    </div>
    <div class="card">
      <h2>Conta</h2>
      <div class="actions" style="margin-top:0">
        ${convite ? `<button class="primary" id="b-instalar">Instalar app</button>` : ""}
        <button id="b-exportar">Exportar cópia (JSON)</button>
        <button class="danger" id="b-sair">Sair</button>
      </div>
    </div>`;
}

/* ---------- diálogos ---------- */
function dialogo(html, aoSalvar, aoExcluir) {
  const d = document.createElement("dialog");
  d.innerHTML = `<form id="dlg" novalidate>${html}
    <div class="actions" style="justify-content:space-between">
      <span>${aoExcluir ? '<button type="button" class="danger" id="dlg-del">Excluir</button>' : ""}</span>
      <span style="display:flex;gap:8px"><button type="button" id="dlg-cancel">Cancelar</button><button class="primary" type="submit" id="dlg-ok">Salvar</button></span>
    </div></form>`;
  document.body.appendChild(d);
  d.showModal();
  const fechar = () => { d.close(); d.remove(); };
  d.querySelector("#dlg-cancel").onclick = fechar;
  d.addEventListener("cancel", () => d.remove());
  if (aoExcluir) d.querySelector("#dlg-del").onclick = async () => { if (confirm("Excluir mesmo?")) { try { await aoExcluir(); fechar(); } catch {} } };
  d.querySelector("#dlg").onsubmit = async (e) => {
    e.preventDefault();
    const ok = d.querySelector("#dlg-ok"); ok.disabled = true;
    const f = Object.fromEntries(new FormData(e.target));
    e.target.querySelectorAll('input[type="checkbox"]').forEach((cb) => (f[cb.name] = cb.checked));
    try { if ((await aoSalvar(f)) !== false) fechar(); } catch {} finally { ok.disabled = false; }
  };
  return d;
}

function editarTipo(tp) {
  const novo = !tp; tp = tp || { id: novoId(), nome: "", exemplo: "", horasMin: 10, horasMax: 20, mensalMin: 0, mensalMax: 0, inclui: "" };
  dialogo(`<h2>${novo ? "Novo tipo de projeto" : "Editar tipo"}</h2>
    <label for="d-nome">Nome</label><input id="d-nome" name="nome" required value="${esc(tp.nome)}" />
    <label for="d-ex">Exemplo de projeto</label><input id="d-ex" name="exemplo" value="${esc(tp.exemplo)}" />
    <div class="row"><div><label for="d-hmin">Horas mínimas</label><input id="d-hmin" name="horasMin" type="number" min="0" value="${tp.horasMin}" /></div>
      <div><label for="d-hmax">Horas máximas</label><input id="d-hmax" name="horasMax" type="number" min="0" value="${tp.horasMax}" /></div></div>
    <div class="row"><div><label for="d-mmin">Mensal mínima (R$)</label><input id="d-mmin" name="mensalMin" type="number" min="0" value="${tp.mensalMin}" /></div>
      <div><label for="d-mmax">Mensal máxima (R$)</label><input id="d-mmax" name="mensalMax" type="number" min="0" value="${tp.mensalMax}" /></div></div>
    <label for="d-inc">O que inclui</label><textarea id="d-inc" name="inclui" rows="3">${esc(tp.inclui)}</textarea>`,
    async (f) => {
      if (!f.nome.trim()) { aviso("Informe o nome."); return false; }
      await api("PUT", `/api/tipos/${tp.id}`, f); aviso("Tipo salvo."); await recarregar();
    },
    novo ? null : async () => { await api("DELETE", `/api/tipos/${tp.id}`); calc = null; await recarregar(); });
}

function editarCliente(c, base) {
  const novo = !c;
  c = c || { id: novoId(), nome: "", tipo: base?.tipo || estado.tipos[0]?.id, dev: base?.dev ?? 0, mensal: base?.mensal ?? 0, status: "negociando", obs: "", documento: "", representante: "", endereco: "", email: "", telefone: "" };
  dialogo(`<h2>${novo ? "Novo cliente" : "Editar cliente"}</h2>
    <label for="e-nome">Cliente (nome ou razão social)</label><input id="e-nome" name="nome" required value="${esc(c.nome)}" />
    <label for="e-tipo">Tipo de projeto</label><select id="e-tipo" name="tipo">${estado.tipos.map((x) => `<option value="${x.id}" ${x.id === c.tipo ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}<option value="" ${!c.tipo ? "selected" : ""}>Outro</option></select>
    <div class="row"><div><label for="e-dev">Desenvolvimento (R$)</label><input id="e-dev" name="dev" type="number" min="0" value="${c.dev}" /></div>
      <div><label for="e-men">Mensalidade (R$)</label><input id="e-men" name="mensal" type="number" min="0" value="${c.mensal}" /></div></div>
    <label for="e-st">Situação</label><select id="e-st" name="status">${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}" ${k === c.status ? "selected" : ""}>${l}</option>`).join("")}</select>
    <details ${c.documento ? "open" : ""} style="margin-top:12px"><summary style="cursor:pointer" class="small">Dados para o contrato</summary>
      <div class="row"><div><label for="e-doc">CPF ou CNPJ</label><input id="e-doc" name="documento" value="${esc(maskDoc(c.documento))}"  data-mask="doc" inputmode="numeric" placeholder="000.000.000-00 ou 00.000.000/0000-00" maxlength="18" /></div>
        <div><label for="e-tel">WhatsApp</label><input id="e-tel" name="telefone" value="${esc(maskTel(c.telefone))}"  data-mask="tel" inputmode="numeric" placeholder="(00)00000-0000" maxlength="14" /></div></div>
      <label for="e-rep">Representante (se for empresa)</label><input id="e-rep" name="representante" value="${esc(c.representante)}" />
      <label for="e-end">Endereço</label><input id="e-end" name="endereco" value="${esc(c.endereco)}" />
      <label for="e-email">E-mail</label><input id="e-email" name="email" type="email" value="${esc(c.email)}" />
    </details>
    <label for="e-obs">Observações</label><textarea id="e-obs" name="obs" rows="2" placeholder="Ex.: pago em permuta, reajuste em 12 meses">${esc(c.obs)}</textarea>`,
    async (f) => {
      if (!f.nome.trim()) { aviso("Informe o nome do cliente."); return false; }
      await api("PUT", `/api/clientes/${c.id}`, f); aviso("Cliente salvo."); aba = "clientes"; await recarregar();
    },
    novo ? null : async () => { await api("DELETE", `/api/clientes/${c.id}`); await recarregar(); });
}

/* Contrato: formulário com tudo que vai no PDF. */
function editarContrato(k, base = {}, dadosBase = null) {
  const novo = !k;
  const cfg = estado.config;
  const cli = estado.clientes.find((c) => c.id === (k?.clienteId || base.clienteId));
  const tp = estado.tipos.find((t) => t.id === (base.tipo || cli?.tipo));
  const d = k?.dados || dadosBase || {
    contratante: cli ? { nome: cli.nome, documento: cli.documento, representante: cli.representante, endereco: cli.endereco, email: cli.email, telefone: cli.telefone } : {},
    projeto: { nome: cli ? `Sistema ${cli.nome}` : "", tipo: tp?.nome || "", escopo: tp?.inclui || "", naoInclui: "" },
    valores: { dev: base.dev ?? cli?.dev ?? 0, valorCheio: base.valorCheio ?? 0, parcelas: 1, primeiroVencimento: "", mensal: base.mensal ?? cli?.mensal ?? 0,
      horasSuporte: base.horasSuporte ?? cfg.horasSuporteMes, valorHora: base.valorHora ?? cfg.horaPadrao, diaVencimento: cfg.diaVencimento, inicioMensal: "" },
    modelo: !num(base.dev ?? cli?.dev) && num(base.mensal ?? cli?.mensal) ? "mensal" : "completo", multaRescisao: 50,
    prazoEntregaDias: 30, jaEntregue: false, vigenciaMeses: 12, cidadeForo: cfg.cidadeForo, formaPagamento: cfg.formaPagamento, portfolio: true, data: hojeISO(),
  };
  const v = d.valores || {}, ct = d.contratante || {}, pj = d.projeto || {};
  const id = k?.id || novoId();
  const dlg = dialogo(`<h2>${novo ? "Novo contrato" : `Editar contrato nº ${String(k.numero).padStart(4, "0")}`}</h2>
    <label for="k-modelo">Modelo do contrato</label>
    <select id="k-modelo" name="modelo">
      <option value="completo" ${d.modelo !== "mensal" ? "selected" : ""}>Criação + mensalidade</option>
      <option value="mensal" ${d.modelo === "mensal" ? "selected" : ""}>Só mensalidade (sem cobrar a criação)</option>
    </select>
    <p class="small muted" id="k-modelo-dica" style="margin:6px 0 0"></p>
    <label for="k-cli">Cliente</label>
    <select id="k-cli" name="clienteId"><option value="">— preencher à mão —</option>${estado.clientes.map((c) => `<option value="${c.id}" ${c.id === cli?.id ? "selected" : ""}>${esc(c.nome)}</option>`).join("")}</select>
    <fieldset style="border:0;padding:0;margin:0">
      <legend class="small muted" style="margin-top:14px">Contratante</legend>
      <label for="k-nome">Nome ou razão social</label><input id="k-nome" name="ct_nome" required value="${esc(ct.nome)}" />
      <div class="row"><div><label for="k-doc">CPF ou CNPJ</label><input id="k-doc" name="ct_documento" value="${esc(maskDoc(ct.documento))}"  data-mask="doc" inputmode="numeric" placeholder="000.000.000-00 ou 00.000.000/0000-00" maxlength="18" /></div>
        <div><label for="k-tel">WhatsApp</label><input id="k-tel" name="ct_telefone" value="${esc(maskTel(ct.telefone))}"  data-mask="tel" inputmode="numeric" placeholder="(00)00000-0000" maxlength="14" /></div></div>
      <label for="k-rep">Representante (se empresa)</label><input id="k-rep" name="ct_representante" value="${esc(ct.representante)}" />
      <label for="k-end">Endereço</label><input id="k-end" name="ct_endereco" value="${esc(ct.endereco)}" />
      <label for="k-email">E-mail</label><input id="k-email" name="ct_email" value="${esc(ct.email)}" />
    </fieldset>
    <fieldset style="border:0;padding:0;margin:0">
      <legend class="small muted" style="margin-top:14px">Projeto</legend>
      <label for="k-pnome">Nome do projeto</label><input id="k-pnome" name="pj_nome" value="${esc(pj.nome)}" />
      <label for="k-ptipo">Tipo</label><input id="k-ptipo" name="pj_tipo" value="${esc(pj.tipo)}" />
      <label for="k-esc">O que está incluído</label><textarea id="k-esc" name="pj_escopo" rows="3">${esc(pj.escopo)}</textarea>
      <label for="k-nao">O que não está incluído (opcional)</label><input id="k-nao" name="pj_naoInclui" value="${esc(pj.naoInclui)}" placeholder="Ex.: app nas lojas Apple e Google" />
      <div class="row"><div><label for="k-prazo">Prazo de entrega (dias)</label><input id="k-prazo" name="prazoEntregaDias" type="number" min="1" value="${d.prazoEntregaDias}" /></div>
        <div style="display:flex;align-items:flex-end;gap:8px;padding-bottom:10px"><input type="checkbox" id="k-entregue" name="jaEntregue" ${d.jaEntregue ? "checked" : ""} style="width:auto;min-height:0" /><label for="k-entregue" style="margin:0">Já está no ar</label></div></div>
    </fieldset>
    <fieldset style="border:0;padding:0;margin:0">
      <legend class="small muted" style="margin-top:14px">Valores</legend>
      <div class="row"><div class="so-criacao"><label for="k-dev">Desenvolvimento (R$)</label><input id="k-dev" name="v_dev" type="number" min="0" step="0.01" value="${v.dev}" /></div>
        <div><label for="k-cheio" id="k-cheio-lbl">Valor de referência (R$)</label><input id="k-cheio" name="v_valorCheio" type="number" min="0" step="0.01" value="${v.valorCheio || ""}" placeholder="opcional" /></div></div>
      <div class="row so-criacao"><div><label for="k-parc">Parcelas</label><input id="k-parc" name="v_parcelas" type="number" min="1" max="24" value="${v.parcelas || 1}" /></div>
        <div><label for="k-1venc">1º vencimento</label><input id="k-1venc" name="v_primeiroVencimento" type="date" value="${esc(v.primeiroVencimento)}" /></div></div>
      <div class="row"><div><label for="k-men">Mensalidade (R$)</label><input id="k-men" name="v_mensal" type="number" min="0" step="0.01" value="${v.mensal}" /></div>
        <div><label for="k-inimen">Início da mensalidade</label><input id="k-inimen" name="v_inicioMensal" type="date" value="${esc(v.inicioMensal)}" /></div></div>
      <div class="row3"><div><label for="k-sup">Horas suporte/mês</label><input id="k-sup" name="v_horasSuporte" type="number" min="0" value="${v.horasSuporte}" /></div>
        <div><label for="k-vh">Valor-hora extra (R$)</label><input id="k-vh" name="v_valorHora" type="number" min="0" value="${v.valorHora}" /></div>
        <div><label for="k-dia">Dia de vencimento</label><input id="k-dia" name="v_diaVencimento" type="number" min="1" max="28" value="${v.diaVencimento}" /></div></div>
    </fieldset>
    <fieldset style="border:0;padding:0;margin:0">
      <legend class="small muted" style="margin-top:14px">Condições</legend>
      <div class="row3"><div><label for="k-vig">Vigência (meses)</label><input id="k-vig" name="vigenciaMeses" type="number" min="1" value="${d.vigenciaMeses}" /></div>
        <div class="so-mensal"><label for="k-multa">Multa se sair antes (%)</label><input id="k-multa" name="multaRescisao" type="number" min="0" max="100" value="${d.multaRescisao ?? 50}" /></div>
        <div><label for="k-foro">Foro</label><input id="k-foro" name="cidadeForo" value="${esc(d.cidadeForo)}" /></div>
        <div><label for="k-pag">Pagamento</label><input id="k-pag" name="formaPagamento" value="${esc(d.formaPagamento)}" /></div></div>
      <label for="k-data">Data do contrato</label><input id="k-data" name="data" type="date" value="${esc(d.data)}" />
      <div style="display:flex;align-items:center;gap:8px;margin-top:12px"><input type="checkbox" id="k-port" name="portfolio" ${d.portfolio !== false ? "checked" : ""} style="width:auto;min-height:0" /><label for="k-port" style="margin:0">Autoriza usar no portfólio</label></div>
    </fieldset>`,
    async (f) => {
      if (!f.ct_nome.trim()) { aviso("Informe o nome do contratante."); return false; }
      if (!cfg.contratado?.nome || !cfg.contratado?.documento) { aviso("Preencha seus dados em Ajustes primeiro."); return false; }
      const soMensal = f.modelo === "mensal";
      if (soMensal && !num(f.v_mensal)) { aviso("Informe o valor da mensalidade."); return false; }
      const dados = {
        contratado: cfg.contratado,
        contratante: { nome: f.ct_nome, documento: f.ct_documento, representante: f.ct_representante, endereco: f.ct_endereco, email: f.ct_email, telefone: f.ct_telefone },
        projeto: { nome: f.pj_nome, tipo: f.pj_tipo, escopo: f.pj_escopo, naoInclui: f.pj_naoInclui },
        modelo: f.modelo, multaRescisao: Math.min(100, num(f.multaRescisao)),
        valores: { dev: soMensal ? 0 : num(f.v_dev), valorCheio: num(f.v_valorCheio), parcelas: soMensal ? 1 : Math.max(1, num(f.v_parcelas)), primeiroVencimento: soMensal ? "" : f.v_primeiroVencimento, mensal: num(f.v_mensal),
          horasSuporte: num(f.v_horasSuporte), valorHora: num(f.v_valorHora), diaVencimento: num(f.v_diaVencimento) || 10, inicioMensal: f.v_inicioMensal },
        prazoEntregaDias: num(f.prazoEntregaDias) || 30, jaEntregue: f.jaEntregue, vigenciaMeses: num(f.vigenciaMeses) || 12,
        cidadeForo: f.cidadeForo, formaPagamento: f.formaPagamento, portfolio: f.portfolio, data: f.data || hojeISO(),
      };
      await api("PUT", `/api/contratos/${id}`, { clienteId: f.clienteId, dados });
      aviso("Contrato salvo. Baixe o PDF para assinar."); aba = "contratos"; await recarregar();
    });
  // Só mensalidade: esconde os campos da criação.
  const modelo = () => {
    const mensal = dlg.querySelector("#k-modelo").value === "mensal";
    dlg.querySelectorAll(".so-criacao").forEach((el) => (el.hidden = mensal));
    dlg.querySelectorAll(".so-mensal").forEach((el) => (el.hidden = !mensal));
    dlg.querySelector("#k-cheio-lbl").textContent = mensal ? "Valor para comprar o sistema (R$)" : "Valor de referência (R$)";
    dlg.querySelector("#k-modelo-dica").textContent = mensal
      ? "Para não perder o cliente: ele paga só a mensalidade e usa o sistema enquanto pagar. Se sair antes do prazo mínimo, paga a multa."
      : "O cliente paga a criação do sistema e a mensalidade de hospedagem e suporte.";
  };
  dlg.querySelector("#k-modelo").onchange = modelo; modelo();
  // Trocar o cliente preenche os dados dele.
  dlg.querySelector("#k-cli").onchange = (e) => {
    const c = estado.clientes.find((x) => x.id === e.target.value); if (!c) return;
    const set = (sel, val) => { const el = dlg.querySelector(sel); if (el) el.value = val ?? ""; };
    set("#k-nome", c.nome); set("#k-doc", maskDoc(c.documento)); set("#k-tel", maskTel(c.telefone)); set("#k-rep", c.representante); set("#k-end", c.endereco); set("#k-email", c.email);
    set("#k-dev", c.dev); set("#k-men", c.mensal);
    const t = estado.tipos.find((x) => x.id === c.tipo);
    if (t) { set("#k-ptipo", t.nome); if (!dlg.querySelector("#k-esc").value) set("#k-esc", t.inclui); }
    if (!dlg.querySelector("#k-pnome").value) set("#k-pnome", `Sistema ${c.nome}`);
  };
}

/* ---------- eventos ---------- */
let subindo = null;
document.addEventListener("keydown", (e) => {
  const aberto = e.key === "Escape" && document.querySelector("details.mais[open]");
  if (aberto) { aberto.open = false; aberto.querySelector("summary").focus(); }
});
document.addEventListener("toggle", (e) => {
  if (e.target.matches?.("details.mais") && e.target.open) document.querySelectorAll("details.mais[open]").forEach((d) => d !== e.target && (d.open = false));
}, true);
function ligar() {
  // Calculadora
  if ($("#c-tipo")) {
    $("#c-tipo").onchange = (e) => { calc = calcPadrao(e.target.value); render(); };
    const campos = { "#c-horas": "horas", "#c-hora": "hora", "#c-extras": "extras", "#c-desc": "desconto", "#c-infra": "infra", "#c-sup": "suporte" };
    for (const [sel, k] of Object.entries(campos)) $(sel).onchange = (e) => { calc[k] = num(e.target.value); render(); };
    $("#c-primeiro").onclick = () => { calc.desconto = estado.config.descontoPrimeiro; render(); };
    $("#c-limpar").onclick = () => { calc = null; render(); };
    $("#c-salvar-cliente").onclick = () => { const r = resultado(calc); editarCliente(null, { tipo: calc.tipo, dev: Math.round(r.comDesconto), mensal: Math.round(r.mensal) }); };
    $("#c-contrato").onclick = () => {
      const r = resultado(calc);
      editarContrato(null, { tipo: calc.tipo, dev: Math.round(r.comDesconto), valorCheio: num(calc.desconto) > 0 ? Math.round(r.dev) : 0, mensal: Math.round(r.mensal), horasSuporte: calc.suporte, valorHora: calc.hora });
    };
    $("#c-copiar").onclick = async () => {
      const tp = estado.tipos.find((x) => x.id === calc.tipo); const r = resultado(calc);
      const texto = [`Proposta · ${tp?.nome ?? "Projeto"}`, "", `Inclui: ${tp?.inclui ?? ""}`,
        num(calc.desconto) > 0 ? `Desenvolvimento: ${brl(r.dev)} → valor com desconto: ${brl(r.comDesconto)}` : `Desenvolvimento: ${brl(r.comDesconto)}`,
        `Mensalidade: ${brl(r.mensal)} (hospedagem, correções e até ${calc.suporte} h de suporte por mês)`,
        "Funcionalidades novas são orçadas à parte.", "", "EFCsys · https://www.efcsys.com"].join("\n");
      try { await navigator.clipboard.writeText(texto); aviso("Resumo copiado."); } catch { aviso("Não foi possível copiar."); }
    };
  }
  // Tabela
  document.querySelectorAll("[data-edit-tipo]").forEach((b) => (b.onclick = () => editarTipo(estado.tipos.find((x) => x.id === b.dataset.editTipo))));
  document.querySelectorAll("[data-calc-tipo]").forEach((b) => (b.onclick = () => { calc = calcPadrao(b.dataset.calcTipo); aba = "calc"; render(); scrollTo(0, 0); }));
  if ($("#t-novo")) $("#t-novo").onclick = () => editarTipo(null);
  // Clientes
  document.querySelectorAll("[data-edit-cliente]").forEach((b) => (b.onclick = () => editarCliente(estado.clientes.find((x) => x.id === b.dataset.editCliente))));
  document.querySelectorAll("[data-contrato-cliente]").forEach((b) => (b.onclick = () => editarContrato(null, { clienteId: b.dataset.contratoCliente })));
  if ($("#cl-novo")) $("#cl-novo").onclick = () => editarCliente(null);
  // Contratos
  if ($("#k-novo")) {
    $("#k-novo").onclick = () => editarContrato(null);
    document.querySelectorAll("[data-edit-contrato]").forEach((b) => (b.onclick = () => editarContrato(estado.contratos.find((x) => x.id === b.dataset.editContrato))));
    document.querySelectorAll("[data-copiar-contrato]").forEach((b) => (b.onclick = () => {
      const k = estado.contratos.find((x) => x.id === b.dataset.copiarContrato);
      editarContrato(null, { clienteId: k.clienteId }, { ...k.dados, data: hojeISO() });
    }));
    document.querySelectorAll("[data-status]").forEach((b) => (b.onclick = async () => { await api("POST", `/api/contratos/${b.dataset.status}/status`, { status: b.dataset.valor }); await recarregar(); }));
    document.querySelectorAll("[data-enviado]").forEach((a) => a.addEventListener("click", () => {
      const k = estado.contratos.find((x) => x.id === a.dataset.enviado);
      if (k?.status === "rascunho") api("POST", `/api/contratos/${k.id}/status`, { status: "enviado" }).then(recarregar).catch(() => {});
    }));
    document.querySelectorAll("[data-excluir-contrato]").forEach((b) => (b.onclick = async () => {
      if (!confirm("Excluir este contrato?")) return;
      await api("DELETE", `/api/contratos/${b.dataset.excluirContrato}`); await recarregar();
    }));
    document.querySelectorAll("[data-subir]").forEach((b) => (b.onclick = () => { subindo = b.dataset.subir; $("#k-arquivo").value = ""; $("#k-arquivo").click(); }));
    $("#k-arquivo").onchange = async (e) => {
      const f = e.target.files?.[0]; if (!f || !subindo) return;
      if (f.size > 15e6) return aviso("PDF maior que 15 MB.");
      aviso("Enviando PDF…");
      try {
        await api("POST", `/api/contratos/${subindo}/assinado`, f, { "content-type": "application/pdf", "x-nome-arquivo": encodeURIComponent(f.name) });
        aviso("Contrato marcado como assinado."); await recarregar();
      } catch {}
      subindo = null;
    };
  }
  // Ajustes
  if ($("#f-config")) {
    $("#f-config").onsubmit = async (e) => {
      e.preventDefault();
      await api("PUT", "/api/config", {
        horaMin: num($("#a-min").value), horaMax: num($("#a-max").value), horaPadrao: num($("#a-pad").value),
        descontoPrimeiro: num($("#a-desc").value), horasSuporteMes: num($("#a-sup").value),
        diaVencimento: num($("#a-venc").value), formaPagamento: $("#a-pag").value, cidadeForo: $("#a-foro").value,
        contratado: { nome: $("#a-nome").value, documento: $("#a-doc").value, telefone: $("#a-tel").value, email: $("#a-email").value, endereco: $("#a-end").value },
      });
      calc = null; aviso("Ajustes salvos."); await recarregar();
    };
    const salvarCustos = async () => { await api("PUT", "/api/custos", { custos: estado.custos }); calc = null; await recarregar(); };
    document.querySelectorAll("[data-custo-nome]").forEach((i) => (i.onchange = () => { estado.custos.find((x) => x.id === i.dataset.custoNome).nome = i.value; salvarCustos(); }));
    document.querySelectorAll("[data-custo-valor]").forEach((i) => (i.onchange = () => { estado.custos.find((x) => x.id === i.dataset.custoValor).valor = num(i.value); salvarCustos(); }));
    document.querySelectorAll("[data-custo-del]").forEach((b) => (b.onclick = () => { estado.custos = estado.custos.filter((x) => x.id !== b.dataset.custoDel); salvarCustos(); }));
    $("#cu-novo").onclick = () => { estado.custos.push({ id: novoId(), nome: "Novo custo", valor: 0 }); salvarCustos(); };
    $("#b-exportar").onclick = () => {
      const blob = new Blob([JSON.stringify({ ...estado, exportadoEm: new Date().toISOString() }, null, 2)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `efcsys-precos-${hojeISO()}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $("#b-instalar")?.addEventListener("click", async () => { const c = convite; convite = null; await c?.prompt(); render(); });
    montarCartao2fa();
    $("#b-sair").onclick = async () => {
      await fetch("/api/logout", { method: "POST" }).catch(() => {});
      try { localStorage.removeItem(CACHE_LOCAL); } catch {}
      estado = null; telaLogin();
    };
  }
}

/** Ajustes > Duas etapas: cadastrar ou trocar de celular (pede a senha e, se já houver cadastro, o código atual). */
async function montarCartao2fa() {
  const st = $("#d2-status"), area = $("#d2-area");
  if (!st) return;
  let r;
  try { r = await api("GET", "/api/duas-etapas"); } catch { st.textContent = "Não foi possível ver as duas etapas agora."; return; }
  st.textContent = r.ativo ? `Ativo: você entra com a senha e o código do Google Authenticator. Restam ${r.reserva} códigos de reserva.`
    : "Ainda não cadastrado. Você entra com a senha e com o código do Google Authenticator.";
  area.innerHTML = `<div class="actions" style="margin-top:0"><button id="d2-abrir">${r.ativo ? "Trocar de celular ou gerar códigos novos" : "Cadastrar o celular"}</button></div>`;
  $("#d2-abrir").onclick = () => {
    area.innerHTML = `<form id="d2-form" novalidate>
      <label for="d2-senha">Sua senha</label><input id="d2-senha" type="password" autocomplete="current-password" />
      ${r.ativo && r.modo !== "desligada" ? `<label for="d2-cod">Código atual do autenticador (ou um de reserva)</label><input id="d2-cod" autocomplete="one-time-code" />` : ""}
      <p class="small" id="d2-erro" role="alert" style="color:var(--danger);min-height:18px;margin:6px 0 0"></p>
      <div class="actions"><button class="primary" type="submit">Continuar</button></div>
      <div id="c-area"></div></form>`;
    $("#d2-form").onsubmit = async (e) => {
      e.preventDefault();
      if ($("#d2-form .qr-2fa, #d2-form .reserva-2fa")) return; // o QR já está na tela (Enter no código)
      const senha = $("#d2-senha").value, codigo = $("#d2-cod")?.value.trim();
      if (!senha) return ($("#d2-erro").textContent = "Digite a sua senha.");
      if (r.ativo && r.modo !== "desligada" && !codigo) return ($("#d2-erro").textContent = "Digite o código atual ou um de reserva.");
      e.submitter && (e.submitter.hidden = true);
      await montarCadastro($("#d2-form"), { senha, codigo }, () => { aviso("Duas etapas ativas."); render(); });
      if ($("#d2-form .chave-2fa, #d2-form .reserva-2fa") === null && e.submitter) e.submitter.hidden = false;
    };
  };
}

iniciar();
// Atualização: quando sai versão nova, avisa e só troca quando a pessoa tocar em Atualizar agora.
// "Depois" some com o aviso e ele volta na próxima abertura. A versão nova vem do servidor (/health não passa pelo cache).
async function avisarNovaVersao(reg) {
  if (document.querySelector(".aviso-versao")) return;
  const nova = await fetch("/health", { cache: "no-store" }).then((r) => r.json()).then((d) => d.versao && `v${d.versao}`).catch(() => null);
  if (document.querySelector(".aviso-versao")) return;
  const el = document.createElement("div");
  el.className = "aviso-versao"; el.setAttribute("role", "status");
  el.innerHTML = `<span>Nova versão do Preços: <b>${VERSAO}${nova && nova !== VERSAO ? ` → ${esc(nova)}` : ""}</b></span>
    <div class="acoes"><button type="button" class="ghost" data-depois>Depois</button><button class="primary" type="button" data-atualizar style="min-width:150px">Atualizar agora</button></div>`;
  el.querySelector("[data-depois]").onclick = () => el.remove();
  el.querySelector("[data-atualizar]").onclick = (e) => {
    if (document.querySelector("dialog[open]")) return aviso("Termine o que está editando e toque em Atualizar.");
    e.target.disabled = true; e.target.textContent = "Atualizando…";
    reg.waiting?.postMessage("SKIP_WAITING");
  };
  document.body.appendChild(el);
}

// Instalar app: só aparece quando o navegador oferece (Android/Chrome). No iPhone é pelo Compartilhar → Tela de Início.
let convite = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); convite = e; if (aba === "ajustes" && estado) render(); });
addEventListener("appinstalled", () => { convite = null; aviso("App instalado."); });
if ("serviceWorker" in navigator) window.addEventListener("load", () => {
  let recarregou = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!recarregou) { recarregou = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js").then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) avisarNovaVersao(reg);
    reg.addEventListener("updatefound", () => {
      const novo = reg.installing;
      novo?.addEventListener("statechange", () => { if (novo.state === "installed" && navigator.serviceWorker.controller) avisarNovaVersao(reg); });
    });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch(() => {});
});
