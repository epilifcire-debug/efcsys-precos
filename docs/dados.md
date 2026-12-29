# Mapa de dados pessoais — Preços EFCsys

App de uso pessoal do Eric (controlador). Só ele entra; os clientes não usam o app.
Tudo fica no Postgres da Shard (banco `efcsys`, tabelas `precos_*`), por trás do login com senha e duas etapas.

| Dado | Para quê | Base legal | Quem vê | Vai para onde | Apaga quando |
|---|---|---|---|---|---|
| Nome, CPF/CNPJ, representante, endereço, e-mail e telefone do cliente (`precos_clientes`) | Montar a proposta e o contrato | Execução de contrato e procedimentos preliminares (art. 7º, V) | Só o Eric | PDF do contrato; link de WhatsApp que o Eric abre (o número vai no endereço `wa.me`) | Ao excluir o cliente no app; revisar clientes encerrados uma vez por ano |
| Dados do contratante copiados no contrato (`precos_contratos.dados`) e PDF assinado | Prova do contrato assinado no gov.br | Execução de contrato e exercício regular de direitos (art. 7º, V e VI) | Só o Eric | PDF baixado pelo Eric; o cliente recebe o PDF que ele envia | Rascunho: ao excluir. Assinado não se exclui pelo app; guardar até 5 anos depois do fim do contrato e então apagar no banco |
| Dados do próprio Eric (contratado) em `precos_config` | Aparecer como contratado no contrato | Dado do próprio controlador | Só o Eric | PDF do contrato | Quando ele trocar em Ajustes |
| E-mail do Eric (`ADMIN_EMAIL`, variável da Shard) | Receber o código de 6 números para criar a senha nova | Legítimo interesse (segurança da conta) | Servidor | Servidor de e-mail configurado em `SMTP_*` | Ao trocar a variável |
| Segredo do Google Authenticator e códigos de reserva (`precos_2fa*`, cifrados/hash) | Duas etapas | Legítimo interesse (segurança) | Servidor | — | Ao trocar de celular ou desligar |
| Cópia da última consulta no celular (`localStorage`, chave `efcsys-precos:copia`) com clientes e contratos | Abrir o app sem internet (só leitura) | Mesmo motivo dos dados acima | Quem estiver com o aparelho desbloqueado | Fica só no aparelho | Ao tocar em **Sair**. Sessão vencida não apaga: a cópia continua no aparelho até o próximo Sair |
| Exportar cópia (JSON) em Ajustes | Backup pessoal | Mesmo motivo | Quem tiver o arquivo | Onde o Eric salvar | Responsabilidade do Eric ao guardar/apagar o arquivo |

## Cuidados
- Nenhum dado de cliente vai para serviço de fora além do e-mail do código (só para o próprio Eric) e do link de WhatsApp aberto por ele.
- Pedido de um cliente para ver ou apagar os dados: o Eric atende pelo app (editar ou excluir o cliente). Contrato assinado fica guardado pelo prazo acima, porque é a prova do serviço.
- Vazamento: trocar `SESSION_SECRET` e a senha, conferir o banco e avisar os clientes afetados.
- Não há política de privacidade pública porque ninguém além do Eric usa o app.
