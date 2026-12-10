// Gera o PDF do contrato de prestação de serviços a partir dos dados salvos.
// Modelo de referência: revise com um advogado antes de usar com clientes.
import PDFDocument from "pdfkit";

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Valor por extenso (reais e centavos).
const UN = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CT = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
function ate999(n) {
  if (n === 0) return "";
  if (n === 100) return "cem";
  const c = Math.floor(n / 100), r = n % 100, partes = [];
  if (c) partes.push(CT[c]);
  if (r < 20) { if (r) partes.push(UN[r]); }
  else { partes.push(DZ[Math.floor(r / 10)] + (r % 10 ? " e " + UN[r % 10] : "")); }
  return partes.join(" e ");
}
function inteiroExtenso(n) {
  if (n === 0) return "zero";
  const mi = Math.floor(n / 1e6), mil = Math.floor((n % 1e6) / 1000), resto = n % 1000, partes = [];
  if (mi) partes.push(mi === 1 ? "um milhão" : `${ate999(mi)} milhões`);
  if (mil) partes.push(mil === 1 ? "mil" : `${ate999(mil)} mil`);
  if (resto) partes.push(ate999(resto));
  if (partes.length > 1 && (resto < 100 || resto % 100 === 0) && resto) partes.splice(-1, 1, "e " + partes.at(-1));
  return partes.join(" ").replace(/\s+/g, " ");
}
export function extenso(valor) {
  const total = Math.round((Number(valor) || 0) * 100);
  const reais = Math.floor(total / 100), cent = total % 100;
  const r = reais ? `${inteiroExtenso(reais)} ${reais === 1 ? "real" : "reais"}` : "";
  const ct = cent ? `${inteiroExtenso(cent)} ${cent === 1 ? "centavo" : "centavos"}` : "";
  const txt = [r, ct].filter(Boolean).join(" e ") || "zero reais";
  return /milh(ão|ões)$/.test(inteiroExtenso(reais)) && !cent ? txt.replace(/ (reais)$/, " de reais") : txt;
}
const valorTxt = (v) => `${brl(v)} (${extenso(v)})`;

const dataLonga = (iso) => {
  const d = iso ? new Date(`${iso}T12:00:00`) : new Date();
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
};

// Formatos: CPF 000.000.000-00 · CNPJ 00.000.000/0000-00 · telefone (00)00000-0000
export function formatarDoc(v) {
  const d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  return String(v ?? "").trim();
}
export function formatarTel(v) {
  const d = String(v ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)})${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)})${d.slice(2, 6)}-${d.slice(6)}`;
  return String(v ?? "").trim();
}

function parte(p, papel) {
  const doc = String(p.documento || "").replace(/\D/g, "");
  const tipoDoc = doc.length === 14 ? "CNPJ" : "CPF";
  const pedacos = [`**${p.nome || "[NOME]"}**`];
  pedacos.push(`inscrito(a) no ${tipoDoc} sob o nº ${formatarDoc(p.documento) || "[DOCUMENTO]"}`);
  if (p.representante) pedacos.push(`neste ato representado(a) por ${p.representante}`);
  pedacos.push(`com endereço em ${p.endereco || "[ENDEREÇO]"}`);
  const contato = [p.email, formatarTel(p.telefone)].filter(Boolean).join(", ");
  if (contato) pedacos.push(`contato: ${contato}`);
  return `${pedacos.join(", ")}, doravante denominado(a) **${papel}**.`;
}

/** Monta o texto do contrato (lista de [titulo, paragrafos]). */
export function clausulas(d) {
  const v = d.valores || {};
  const parcelas = Math.max(1, Number(v.parcelas) || 1);
  const valorParcela = (Number(v.dev) || 0) / parcelas;
  // Modelo "mensal": sem cobrança de desenvolvimento; o cliente paga só a mensalidade (licença de uso).
  const soMensal = d.modelo === "mensal";
  const temMensal = soMensal || Number(v.mensal) > 0;
  const fidelidade = Number(d.vigenciaMeses) || 12;
  const c = [];
  let n = 0;
  const cl = (titulo, ...ps) => c.push([`CLÁUSULA ${++n}ª — ${titulo}`, ps.filter(Boolean)]);

  cl("DO OBJETO", soMensal
    ? `O presente contrato tem por objeto a disponibilização, pelo CONTRATADO, do sistema **${d.projeto?.nome || "[PROJETO]"}** (${d.projeto?.tipo || "sistema sob medida"}), sob a forma de licença de uso mensal, incluindo a implantação conforme o escopo da Cláusula 2ª e a hospedagem, a manutenção e o suporte descritos na Cláusula 4ª.`
    : `O presente contrato tem por objeto o desenvolvimento, pelo CONTRATADO, de **${d.projeto?.nome || "[PROJETO]"}** (${d.projeto?.tipo || "sistema sob medida"}), conforme o escopo descrito na Cláusula 2ª, bem como${temMensal ? " a hospedagem, a manutenção e o suporte descritos na Cláusula 5ª" : " a entrega do sistema em funcionamento"}.`,
    soMensal ? "Neste modelo não há cobrança pelo desenvolvimento do sistema: o CONTRATANTE remunera o CONTRATADO exclusivamente pela mensalidade." : null);
  cl("DO ESCOPO",
    `Estão incluídos no escopo: ${d.projeto?.escopo || "[ESCOPO]"}.`,
    d.projeto?.naoInclui ? `Não estão incluídos no escopo: ${d.projeto.naoInclui}.` : null,
    `Qualquer funcionalidade, tela, integração ou alteração não descrita acima será considerada serviço adicional, tratado na Cláusula ${soMensal || !temMensal ? 5 : 6}ª.`);
  cl("DO PRAZO DE ENTREGA E DO ACEITE",
    `O CONTRATADO entregará o sistema em funcionamento em até ${d.prazoEntregaDias || 30} (${inteiroExtenso(Number(d.prazoEntregaDias) || 30)}) dias corridos, contados da assinatura deste contrato e do recebimento das informações e materiais necessários fornecidos pelo CONTRATANTE.`,
    "Após a entrega, o CONTRATANTE terá 7 (sete) dias corridos para testar e apontar, por escrito, falhas em relação ao escopo contratado. Não havendo apontamentos nesse prazo, o sistema será considerado aceito.",
    d.jaEntregue ? "As partes reconhecem que o sistema já se encontra em funcionamento na data de assinatura deste contrato." : null);
  if (!soMensal) cl("DO VALOR DO DESENVOLVIMENTO E DO PAGAMENTO",
    `Pelo desenvolvimento, o CONTRATANTE pagará ao CONTRATADO o valor total de ${valorTxt(v.dev)}${parcelas > 1 ? `, dividido em ${parcelas} (${inteiroExtenso(parcelas)}) parcelas de ${valorTxt(valorParcela)}` : ", em parcela única"}, por meio de ${d.formaPagamento || "Pix"}.`,
    v.primeiroVencimento ? `A primeira parcela vence em ${new Date(`${v.primeiroVencimento}T12:00:00`).toLocaleDateString("pt-BR")}${parcelas > 1 ? ", e as demais no mesmo dia dos meses seguintes" : ""}.` : null,
    Number(v.valorCheio) > Number(v.dev) ? `As partes registram que o valor de referência do desenvolvimento é de ${valorTxt(v.valorCheio)}, concedido com desconto de parceria para este contrato, desconto este que não se aplica a serviços adicionais nem a contratos futuros.` : null,
    "O atraso no pagamento implicará multa de 2% (dois por cento) e juros de 1% (um por cento) ao mês sobre o valor devido.");
  if (temMensal) {
    cl(soMensal ? "DA MENSALIDADE (LICENÇA DE USO, HOSPEDAGEM, MANUTENÇÃO E SUPORTE)" : "DA MENSALIDADE (HOSPEDAGEM, MANUTENÇÃO E SUPORTE)",
      `Pela ${soMensal ? "licença de uso, " : ""}hospedagem, manutenção e suporte do sistema, o CONTRATANTE pagará ao CONTRATADO a mensalidade de ${valorTxt(v.mensal)}, com vencimento todo dia ${v.diaVencimento || 10} de cada mês${v.inicioMensal ? `, a partir de ${new Date(`${v.inicioMensal}T12:00:00`).toLocaleDateString("pt-BR")}` : ""}, por meio de ${d.formaPagamento || "Pix"}.`,
      `A mensalidade inclui: hospedagem do sistema e do banco de dados, domínio ou subdomínio, correção de erros (falhas em funcionalidades já entregues) e até ${v.horasSuporte ?? 2} (${inteiroExtenso(Number(v.horasSuporte ?? 2))}) hora(s) de suporte por mês para ajustes simples. Horas de suporte não utilizadas não se acumulam para os meses seguintes.`,
      "Custos de serviços de terceiros contratados a pedido do CONTRATANTE (por exemplo, número de WhatsApp, envio de SMS ou e-mail em volume, gateways de pagamento) não estão incluídos e serão informados previamente.",
      "O atraso superior a 30 (trinta) dias no pagamento da mensalidade autoriza o CONTRATADO a suspender o acesso ao sistema até a regularização, sem perda dos dados do CONTRATANTE.",
      soMensal ? "O atraso no pagamento implicará multa de 2% (dois por cento) e juros de 1% (um por cento) ao mês sobre o valor devido." : null,
      soMensal && Number(v.valorCheio) > 0 ? `Caso o CONTRATANTE deseje adquirir o desenvolvimento do sistema, o valor de referência é de ${valorTxt(v.valorCheio)}, a ser tratado em aditivo ou novo contrato.` : null);
  }
  cl("DOS SERVIÇOS ADICIONAIS",
    `Funcionalidades novas, alterações fora do escopo e horas de suporte além das incluídas serão orçadas previamente e cobradas à parte, com base no valor de ${valorTxt(v.valorHora || 60)} por hora, e só serão executadas após aprovação por escrito (inclusive por mensagem) do CONTRATANTE.`);
  if (temMensal) {
    cl("DO REAJUSTE",
      "Os valores da mensalidade e da hora de serviço adicional serão reajustados a cada 12 (doze) meses pela variação acumulada do IPCA/IBGE ou, na sua falta, por outro índice oficial que o substitua.");
  }
  cl("DA PROPRIEDADE INTELECTUAL E DA LICENÇA DE USO",
    "O código-fonte, a arquitetura e os componentes desenvolvidos pertencem ao CONTRATADO, que poderá reutilizá-los em outros projetos, sem incluir dados, marcas ou conteúdos do CONTRATANTE.",
    `O CONTRATANTE recebe licença de uso do sistema, não exclusiva e intransferível, ${temMensal ? `pelo período em que este contrato estiver vigente${soMensal ? " e a mensalidade estiver em dia" : ""}` : "por prazo indeterminado"}, para uso em seu próprio negócio.`,
    soMensal ? "Encerrado este contrato, o acesso ao sistema será desativado, assegurada ao CONTRATANTE a exportação de seus dados na forma da cláusula seguinte." : null,
    "A marca, o logotipo, os textos, as imagens e todos os dados cadastrados no sistema pertencem ao CONTRATANTE.");
  cl("DOS DADOS E DA LGPD",
    "O CONTRATADO tratará os dados pessoais cadastrados no sistema apenas para prestar os serviços deste contrato, adotando medidas de segurança adequadas, nos termos da Lei nº 13.709/2018 (LGPD). O CONTRATANTE é o controlador desses dados e responde pela base legal de sua coleta.",
    "Ao fim do contrato, o CONTRATADO fornecerá, a pedido do CONTRATANTE feito em até 30 (trinta) dias, uma exportação dos dados em formato de planilha ou arquivo de banco de dados, e depois os excluirá.");
  cl("DAS OBRIGAÇÕES DAS PARTES",
    "Cabe ao CONTRATADO: executar os serviços com qualidade e dentro do escopo; manter o sistema hospedado e funcionando enquanto a mensalidade estiver em dia; responder aos chamados de suporte em até 2 (dois) dias úteis.",
    "Cabe ao CONTRATANTE: fornecer as informações e materiais necessários; efetuar os pagamentos nas datas combinadas; usar o sistema conforme sua finalidade; manter suas senhas em sigilo.");
  cl("DA DISPONIBILIDADE E DA RESPONSABILIDADE",
    "O sistema depende de serviços de terceiros (hospedagem, banco de dados, WhatsApp e internet). O CONTRATADO não responde por indisponibilidades causadas por esses serviços, mas atuará para restabelecer o funcionamento no menor prazo possível.",
    "A responsabilidade do CONTRATADO por eventuais danos fica limitada ao valor pago pelo CONTRATANTE nos 12 (doze) meses anteriores ao fato.");
  cl("DA VIGÊNCIA E DA RESCISÃO",
    temMensal
      ? `Este contrato vigora por ${d.vigenciaMeses || 12} (${inteiroExtenso(Number(d.vigenciaMeses) || 12)}) meses a partir da assinatura, renovando-se automaticamente por períodos iguais, salvo aviso em contrário de qualquer das partes com 30 (trinta) dias de antecedência.`
      : "Este contrato vigora até a entrega e o pagamento integral do desenvolvimento.",
    soMensal
      ? `Considerando que o desenvolvimento não foi cobrado, a rescisão antecipada pelo CONTRATANTE, sem justa causa, antes de completar o período mínimo de ${fidelidade} meses, implicará multa de ${Number(d.multaRescisao ?? 50)}% (${inteiroExtenso(Number(d.multaRescisao ?? 50))} por cento) sobre a soma das mensalidades que faltarem até o fim desse período.`
      : temMensal ? `A rescisão antecipada pelo CONTRATANTE, sem justa causa, antes de completar o período mínimo de ${fidelidade} meses, implicará o pagamento das parcelas do desenvolvimento ainda em aberto.` : null,
    "Qualquer parte poderá rescindir o contrato em caso de descumprimento das obrigações pela outra, se não corrigido em 15 (quinze) dias após notificação.");
  if (d.portfolio !== false) {
    cl("DA DIVULGAÇÃO",
      "O CONTRATANTE autoriza o CONTRATADO a citar o projeto em seu portfólio, site e redes sociais, inclusive com imagens das telas, sem expor dados pessoais de usuários.");
  }
  cl("DA ASSINATURA ELETRÔNICA",
    "As partes reconhecem como válida a assinatura deste contrato por meio eletrônico, inclusive pela assinatura eletrônica avançada do portal gov.br, nos termos da Lei nº 14.063/2020 e da Medida Provisória nº 2.200-2/2001.");
  cl("DO FORO",
    `Fica eleito o foro da comarca de ${d.cidadeForo || "[CIDADE/UF]"} para resolver qualquer questão deste contrato, com renúncia a qualquer outro.`);
  return c;
}

/** Gera o PDF e devolve um Buffer. */
export function gerarPdf(d, numero) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: "A4", bufferPages: true, margins: { top: 64, bottom: 64, left: 64, right: 64 }, info: { Title: `Contrato ${numero} — ${d.contratante?.nome || ""}`, Author: d.contratado?.nome || "EFCsys" } });
    const partes = [];
    pdf.on("data", (b) => partes.push(b));
    pdf.on("end", () => resolve(Buffer.concat(partes)));
    pdf.on("error", reject);

    const corpo = { width: pdf.page.width - 128, align: "justify", lineGap: 3 };
    // Texto com trechos em **negrito**.
    const paragrafo = (texto, opts = {}) => {
      // O pdfkit apaga o espaço no começo de um trecho "continued"; então o espaço
      // vai para o fim do trecho anterior.
      const pedacos = String(texto).split(/(\*\*[^*]+\*\*)/).filter(Boolean)
        .map((p) => ({ negrito: p.startsWith("**"), t: p.startsWith("**") ? p.slice(2, -2) : p }));
      for (let i = 1; i < pedacos.length; i++) {
        const m = pedacos[i].t.match(/^\s+/);
        if (m) { pedacos[i - 1].t += m[0]; pedacos[i].t = pedacos[i].t.slice(m[0].length); }
      }
      pedacos.forEach((p, i) => {
        pdf.font(p.negrito ? "Helvetica-Bold" : "Helvetica").fontSize(10.5)
          .text(p.t, { ...corpo, ...opts, continued: i < pedacos.length - 1 });
      });
      pdf.moveDown(0.6);
    };

    pdf.font("Helvetica-Bold").fontSize(13).text(d.modelo === "mensal" ? "CONTRATO DE LICENÇA DE USO, HOSPEDAGEM E MANUTENÇÃO DE SOFTWARE" : "CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE DESENVOLVIMENTO DE SOFTWARE", { align: "center" });
    pdf.moveDown(0.3);
    pdf.font("Helvetica").fontSize(9.5).fillColor("#555555").text(`Contrato nº ${String(numero).padStart(4, "0")}/${new Date().getFullYear()}`, { align: "center" });
    pdf.fillColor("#000000").moveDown(1.2);

    paragrafo(`De um lado, ${parte(d.contratante || {}, "CONTRATANTE")}`);
    paragrafo(`De outro lado, ${parte(d.contratado || {}, "CONTRATADO")}`);
    paragrafo("As partes acima identificadas têm entre si justo e contratado o presente Contrato de Prestação de Serviços, que se regerá pelas cláusulas e condições a seguir.");
    pdf.moveDown(0.4);

    for (const [titulo, ps] of clausulas(d)) {
      if (pdf.y > pdf.page.height - 140) pdf.addPage();
      pdf.font("Helvetica-Bold").fontSize(10.5).text(titulo, { width: corpo.width });
      pdf.moveDown(0.35);
      ps.forEach((p) => paragrafo(p));
      pdf.moveDown(0.3);
    }

    if (pdf.y > pdf.page.height - 260) pdf.addPage();
    pdf.moveDown(0.5);
    paragrafo(`E, por estarem de acordo, as partes assinam este contrato eletronicamente.`);
    pdf.font("Helvetica").fontSize(10.5).text(`${(d.cidadeForo || "").split("/")[0] || "[Cidade]"}, ${dataLonga(d.data)}.`, { width: corpo.width });
    pdf.moveDown(3);

    const assinatura = (p, papel) => {
      const y = pdf.y;
      pdf.moveTo(64, y).lineTo(64 + 240, y).lineWidth(0.7).strokeColor("#333333").stroke();
      pdf.moveDown(0.3);
      pdf.font("Helvetica-Bold").fontSize(10).text(p.nome || "[NOME]", 64, pdf.y, { width: 300 });
      pdf.font("Helvetica").fontSize(9).fillColor("#555555").text(`${papel} · ${formatarDoc(p.documento)}`, { width: 300 });
      pdf.text("Assinatura eletrônica via gov.br", { width: 300 });
      pdf.fillColor("#000000").moveDown(2.4);
    };
    assinatura(d.contratante || {}, "CONTRATANTE");
    assinatura(d.contratado || {}, "CONTRATADO");

    // Rodapé com numeração de páginas.
    const total = pdf.bufferedPageRange().count;
    for (let i = 0; i < total; i++) {
      pdf.switchToPage(i);
      const bottom = pdf.page.margins.bottom;
      pdf.page.margins.bottom = 0;
      pdf.font("Helvetica").fontSize(8).fillColor("#888888")
        .text(`Contrato nº ${String(numero).padStart(4, "0")} · página ${i + 1} de ${total}`, 64, pdf.page.height - 40, { width: pdf.page.width - 128, align: "center" });
      pdf.page.margins.bottom = bottom;
    }
    pdf.end();
  });
}
