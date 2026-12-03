// Valores de referência para programador júnior. Só entram no banco na primeira execução;
// depois tudo é editado pelo app (aba Ajustes e Tabela).
export const PADRAO = {
  config: {
    horaMin: 50,
    horaMax: 80,
    horaPadrao: 60,
    descontoPrimeiro: 40,
    horasSuporteMes: 2,
    // Dados do contratado (você) usados no contrato — preencha em Ajustes.
    contratado: { nome: "", documento: "", endereco: "", email: "", telefone: "" },
    cidadeForo: "Aracaju/SE",
    diaVencimento: 10,
    formaPagamento: "Pix",
  },
  custos: [
    { id: "c1", nome: "Shard Cloud (parte do plano por app)", valor: 40 },
    { id: "c2", nome: "Banco de dados", valor: 0 },
    { id: "c3", nome: "Domínio / subdomínio efcsys", valor: 0 },
    { id: "c4", nome: "Servidor do bot de WhatsApp", valor: 0 },
  ],
  tipos: [
    { id: "t1", nome: "Página de link na bio / personal", exemplo: "Personal Waleska", horasMin: 20, horasMax: 30, mensalMin: 100, mensalMax: 150, inclui: "Página única, agenda de horários, botão de WhatsApp, captação de contatos" },
    { id: "t2", nome: "Site institucional / landing page", exemplo: "Portfólio EFCsys", horasMin: 15, horasMax: 35, mensalMin: 80, mensalMax: 150, inclui: "Até 5 seções, formulário de contato, SEO básico, domínio" },
    { id: "t3", nome: "Joguinho web (PWA)", exemplo: "Precaju O Jogo", horasMin: 30, horasMax: 60, mensalMin: 50, mensalMax: 150, inclui: "1 jogo, ranking com login, instalável no celular, hospedagem estática" },
    { id: "t4", nome: "Bot de WhatsApp", exemplo: "Bot do Wine / PointBot", horasMin: 25, horasMax: 50, mensalMin: 150, mensalMax: 300, inclui: "Conexão por QR Code, avisos e confirmações automáticas, painel de status" },
    { id: "t5", nome: "Robô de automação web", exemplo: "bot.adm, AcheTickets, PCD", horasMin: 20, horasMax: 50, mensalMin: 100, mensalMax: 250, inclui: "Login no site, coleta ou preenchimento automático, relatório do que foi feito" },
    { id: "t6", nome: "App de reservas de áreas comuns (condomínio)", exemplo: "Port Saint John", horasMin: 60, horasMax: 100, mensalMin: 250, mensalMax: 500, inclui: "Reservas por área e dia, aprovação da síndica, avisos no WhatsApp, painel adm" },
    { id: "t7", nome: "Sistema de gestão de academia / estúdio", exemplo: "Wine Barbell Club", horasMin: 150, horasMax: 200, mensalMin: 300, mensalMax: 500, inclui: "Planos, pagamentos, reservas de aulas, eventos, painel, bot de WhatsApp" },
    { id: "t8", nome: "Sistema de gestão de eventos", exemplo: "Cortesias, Agenda de Artistas, EVENTOID", horasMin: 60, horasMax: 120, mensalMin: 200, mensalMax: 400, inclui: "Cadastros, perfis de acesso, relatórios, exportação, painel adm" },
    { id: "t9", nome: "Migração para fora do Lovable", exemplo: "Migração dos apps", horasMin: 15, horasMax: 40, mensalMin: 0, mensalMax: 0, inclui: "Código no GitHub, deploy na Shard, banco de dados, domínio" },
  ],
};
