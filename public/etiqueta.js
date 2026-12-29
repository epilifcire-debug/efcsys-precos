// Animação própria do Preços EFCsys: "etiqueta".
// Uma etiqueta de preço entra pendurada no barbante, balança e cresce até cobrir (o card ou a tela);
// depois o ilhó (o furo da etiqueta) se abre no meio e mostra o que está por baixo.
// Usada nos três momentos: troca dentro do card, entrada depois do login e abertura já logado.
// Sem dependência. clip-path: path(evenodd, ...) funciona no Safari 13.1+, Chrome e Firefox.

const COR = { corpo: "#121821", borda: "#06B6D4", fio: "#8B98A9" };
const reduz = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const suave = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const quadro = () => new Promise(requestAnimationFrame);

// Contorno da etiqueta em unidades, com o ilhó em (0,0) e a ponta para cima (a etiqueta pendurada).
const CONTORNO = [[0, -30], [49, 2], [41, 10], [41, 160], [-41, 160], [-41, 10], [-49, 2]];

function caminhoEtiqueta(px, py, s, ang, furo) {
  const c = Math.cos(ang), n = Math.sin(ang);
  const pts = CONTORNO.map(([x, y]) => `${(px + (x * c - y * n) * s).toFixed(1)} ${(py + (x * n + y * c) * s).toFixed(1)}`);
  let d = `M${pts.join("L")}Z`;
  if (furo > 0.5) d += circulo(px, py, furo);
  return `path(evenodd, "${d}")`;
}
const circulo = (x, y, r) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0Z`;
const caminhoIlho = (w, h, r) => `path(evenodd, "M-2 -2H${w + 2}V${h + 2}H-2Z${r > 0.5 ? circulo(w / 2, h / 2, r) : ""}")`;

function camada(dentro, fixa) {
  const el = document.createElement("div");
  el.className = "et-camada";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = `position:${fixa ? "fixed" : "absolute"};inset:0;z-index:${fixa ? 90 : 5};pointer-events:auto;overflow:hidden`;
  el.innerHTML = `<div class="et-fio" style="position:absolute;top:0;width:2px;margin-left:-1px;background:${COR.fio};transform-origin:top"></div>
    <div class="et-borda" style="position:absolute;inset:0;background:${COR.borda}"></div>
    <div class="et-corpo" style="position:absolute;inset:0;background:${COR.corpo}"></div>
    ${fixa ? `<div class="et-ilho"><img src="icons/logo-256.png" alt="" width="40" height="40" /></div>` : ""}`;
  dentro.appendChild(el);
  return el;
}

/** Cobre a caixa: balança pendurada e cresce até cobrir tudo. */
async function cobrir(el, ms) {
  const fio = el.querySelector(".et-fio"), borda = el.querySelector(".et-borda"), corpo = el.querySelector(".et-corpo"), ilho = el.querySelector(".et-ilho");
  const w = el.clientWidth, h = el.clientHeight;
  const px = w / 2, py = h * 0.2;
  const s0 = Math.min(w, h) * 0.3 / 160;                       // pendurada: ~30% do menor lado
  const s1 = Math.max(w / 2 / 41, (h - py) / 160, (py + w / 2) / 20) * 1.15; // grande o bastante para cobrir as quinas
  if (ilho) ilho.style.opacity = "0";
  const t0 = performance.now();
  for (;;) {
    const p = clamp((performance.now() - t0) / ms);
    const cresce = suave(clamp((p - 0.35) / 0.65));
    const s = s0 + (s1 - s0) * cresce;
    const ang = 0.5 * (1 - p) ** 1.6 * Math.cos(p * Math.PI * 3.2);
    const furo = 7 * s0 * (1 - cresce);
    corpo.style.clipPath = caminhoEtiqueta(px, py, s, ang, furo);
    borda.style.clipPath = caminhoEtiqueta(px, py, s + 3 / 41, ang, Math.max(0, furo - 3));
    fio.style.left = `${px}px`; fio.style.height = `${py}px`; fio.style.opacity = String(1 - cresce);
    if (p >= 1) break;
    await quadro();
  }
  corpo.style.clipPath = borda.style.clipPath = "none";
  fio.style.opacity = "0";
  if (ilho) ilho.style.opacity = "1";
}

/** Abre o ilhó no meio até mostrar tudo e tira a camada. */
async function abrir(el, ms) {
  const borda = el.querySelector(".et-borda"), corpo = el.querySelector(".et-corpo"), ilho = el.querySelector(".et-ilho");
  const w = el.clientWidth, h = el.clientHeight, fim = Math.hypot(w, h) / 2 + 8;
  if (ilho) ilho.style.opacity = "0";
  el.style.pointerEvents = "none";
  const t0 = performance.now();
  for (;;) {
    const p = clamp((performance.now() - t0) / ms);
    const r = 18 + (fim - 18) * suave(p);
    corpo.style.clipPath = caminhoIlho(w, h, r);
    borda.style.clipPath = caminhoIlho(w, h, Math.max(0, r - 4));
    if (p >= 1) break;
    await quadro();
  }
  el.remove();
}

let ocupado = false;

/** Troca dentro do card (entrar ↔ recuperar ↔ código ↔ duas etapas). onMeio troca o conteúdo. */
export async function trocaCard(card, { onMeio }) {
  if (ocupado) return;
  if (reduz()) return void (await onMeio());
  ocupado = true;
  const el = camada(card, false);
  try {
    await cobrir(el, 480);
    await onMeio();
    await quadro();
    await abrir(el, 420);
  } finally { el.remove(); ocupado = false; }
}

/** Depois do login: cobre a tela, carrega o painel por baixo e abre o ilhó já no painel. */
export async function tela(carregar) {
  if (ocupado) return;
  if (reduz()) return void (await carregar());
  ocupado = true;
  const el = camada(document.body, true);
  try {
    await cobrir(el, 720);
    await carregar();
    await quadro();
    await abrir(el, 560);
  } finally { el.remove(); ocupado = false; }
}

/** Abertura já logado: a camada #abertura (só CSS até aqui) se abre no painel. anima:false tira na hora. */
export async function abrirApp({ anima = true } = {}) {
  const fixa = document.getElementById("abertura");
  if (!fixa) return;
  // Abriu em menos de 300 ms: a camada nem apareceu, então sai sem animar.
  if (!anima || reduz() || getComputedStyle(fixa).visibility !== "visible") return fixa.remove();
  const el = camada(document.body, true); // mesma cara da camada fixa: troca sem piscar
  fixa.remove();
  await abrir(el, 650);
}
