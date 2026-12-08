# Contexto: Salão Agendamento

> Versão sanitizada do contexto 10 do projeto DEVSYSTEM (08/12/2026). Repositório público: sem
> segredos, sem dados reais, sem hosts ou caminhos de servidor e sem links privados. É histórico
> registrado, não leitura atual: confirme antes de agir.

**Tipo:** repositório e frente de produto. **Estado:** em desenvolvimento/homologação; não há
deploy confirmado.

## Produto e atores

- Público: reserva e gerencia horário (token de gestão).
- Profissionais: grade, serviços e indisponibilidades.
- Administração: cadastros e acompanhamento dos agendamentos.
- Modelo de dados (Prisma): Category/Service, Professional/ProfessionalService, Shift/TimeOff,
  Booking/BookingBlock/ManageToken, Payment/PaymentEvent, Alert/Outbox, AdminUser/AdminSession.
- Tarefas periódicas: conciliação de pagamentos, expiração de reservas, avisos, limpeza e Outbox.

Mercado Pago (Pix/cartão, reembolso) e e-mail estão no desenho, mas a execução real dessas
integrações não foi comprovada.

## PRs em aberto

- PR #1: configuração do Claude Code (CLAUDE.md, hooks, skill `/verificar`) e ajustes.
- PR #2 (base no #1): empacotamento Docker para VM/VPS, Compose, tarefas e backup. Relata 233
  testes e validação isolada; o número vem do relato do PR, não de reexecução.
- O repositório não tem CI no GitHub Actions.

## Pendências e ordem

1. Consolidar requisitos do estabelecimento (serviços, profissionais, horários, preços, política
   de cancelamento/reembolso validada pelo responsável, retenção de dados).
2. Revisar a ordem #1 → #2 e criar CI.
3. Em VM isolada com dados fictícios: reservas concorrentes no mesmo horário, intervalo
   indisponível, token de gestão, cancelamento, expiração e backup/restore. Jobs sem
   destinatários reais.
4. Só com autorização: pagamento em sandbox (eventos válidos, repetidos e fora de ordem) e SMTP em
   destino de teste.
5. Para ir ao ar: HTTPS, tarefas verificadas, backup fora do host com restauração demonstrada,
   alerta e rollback definidos.

**Aceite mínimo de homologação:** horários concorrentes não duplicam reservas, expiração libera
disponibilidade, eventos repetidos não duplicam cobranças, backup restaura e a jornada é
reproduzível com dados fictícios.

Este projeto não é o "outro agendamento" ainda sem nome citado no DEVSYSTEM; não os relacione sem
confirmação do Anderson.
