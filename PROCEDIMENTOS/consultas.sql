-- =====================================================================
-- Consultas da homologação (HeidiSQL, banco "salao", usuário "salao")
-- Selecione o bloco que quer e execute só ele (Ctrl+F9 = seleção; F9 = tudo).
-- Horários ficam em UTC no banco; aqui são mostrados no horário de Brasília (-03:00).
-- As seções 1 a 7 só leem. A seção 8 altera dados: use só quando precisar.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Conferência rápida do cadastro (esperado hoje: 1 · 6 · 1 · 6 · 6)
-- ---------------------------------------------------------------------
SELECT (SELECT COUNT(*) FROM Category) categorias,
       (SELECT COUNT(*) FROM Service WHERE active = 1) servicos_ativos,
       (SELECT COUNT(*) FROM Professional WHERE active = 1) profissionais_ativas,
       (SELECT COUNT(*) FROM ProfessionalService) ligacoes,
       (SELECT COUNT(*) FROM Shift) turnos;


-- ---------------------------------------------------------------------
-- 2. Serviços, preço e quem atende
-- ---------------------------------------------------------------------
SELECT c.name AS categoria, s.id, s.name AS servico, s.durationMin AS minutos,
       CONCAT('R$ ', FORMAT(s.priceCents / 100, 2, 'pt_BR')) AS preco,
       IF(s.active, 'ativo', 'inativo') AS situacao,
       GROUP_CONCAT(p.name ORDER BY p.name SEPARATOR ', ') AS profissionais
FROM Service s
JOIN Category c ON c.id = s.categoryId
LEFT JOIN ProfessionalService ps ON ps.serviceId = s.id
LEFT JOIN Professional p ON p.id = ps.professionalId AND p.active = 1
GROUP BY s.id
ORDER BY c.position, c.name, s.id;


-- ---------------------------------------------------------------------
-- 3. Expediente das profissionais (0 = domingo ... 6 = sábado)
-- ---------------------------------------------------------------------
SELECT p.name AS profissional,
       ELT(sh.weekday + 1, 'domingo','segunda','terça','quarta','quinta','sexta','sábado') AS dia,
       TIME_FORMAT(SEC_TO_TIME(sh.startMin * 60), '%H:%i') AS inicio,
       TIME_FORMAT(SEC_TO_TIME(sh.endMin * 60), '%H:%i') AS fim
FROM Shift sh JOIN Professional p ON p.id = sh.professionalId
ORDER BY p.name, sh.weekday, sh.startMin;


-- ---------------------------------------------------------------------
-- 4. Agenda: agendamentos de hoje em diante (confirmados e reservados)
--    Para outro dia, troque CURDATE() por '2026-12-10'.
-- ---------------------------------------------------------------------
SELECT DATE_FORMAT(CONVERT_TZ(b.startsAt, '+00:00', '-03:00'), '%d/%m %H:%i') AS inicio,
       DATE_FORMAT(CONVERT_TZ(b.endsAt,   '+00:00', '-03:00'), '%H:%i')       AS fim,
       s.name AS servico, p.name AS profissional, b.status AS situacao,
       b.customerName AS cliente, pay.status AS pagamento
FROM Booking b
JOIN Service s ON s.id = b.serviceId
JOIN Professional p ON p.id = b.professionalId
LEFT JOIN Payment pay ON pay.bookingId = b.id
WHERE b.startsAt >= CONVERT_TZ(CONCAT(CURDATE(), ' 00:00:00'), '-03:00', '+00:00')
  AND b.status IN ('RESERVED', 'CONFIRMED')
ORDER BY b.startsAt;


-- ---------------------------------------------------------------------
-- 5. Resumo por situação (agendamentos e pagamentos)
-- ---------------------------------------------------------------------
SELECT status AS agendamento, COUNT(*) AS total FROM Booking GROUP BY status ORDER BY status;
SELECT status AS pagamento, COUNT(*) AS total,
       CONCAT('R$ ', FORMAT(SUM(amountCents) / 100, 2, 'pt_BR')) AS valor
FROM Payment GROUP BY status ORDER BY status;


-- ---------------------------------------------------------------------
-- 6. Pontos que pedem atenção
-- ---------------------------------------------------------------------
-- 6.1 Alertas abertos (o painel também mostra)
SELECT id, kind AS tipo, DATE_FORMAT(CONVERT_TZ(createdAt, '+00:00', '-03:00'), '%d/%m %H:%i') AS criado
FROM Alert WHERE resolvedAt IS NULL ORDER BY createdAt;

-- 6.2 Fila de e-mails e tarefas que ainda não saíram (tentativas e último erro)
SELECT id, kind AS tipo, attempts AS tentativas,
       DATE_FORMAT(CONVERT_TZ(nextAttempt, '+00:00', '-03:00'), '%d/%m %H:%i') AS proxima_tentativa,
       LEFT(lastError, 120) AS ultimo_erro
FROM Outbox WHERE doneAt IS NULL ORDER BY nextAttempt;

-- 6.3 Reembolsos pendentes ou com falha
SELECT p.status, CONCAT('R$ ', FORMAT(p.amountCents / 100, 2, 'pt_BR')) AS valor,
       DATE_FORMAT(CONVERT_TZ(b.startsAt, '+00:00', '-03:00'), '%d/%m %H:%i') AS horario
FROM Payment p JOIN Booking b ON b.id = p.bookingId
WHERE p.status IN ('REFUND_PENDING', 'REFUND_FAILED');

-- 6.4 Reservas que ainda seguram horário sem pagamento (o normal é sumirem em minutos)
SELECT DATE_FORMAT(CONVERT_TZ(startsAt, '+00:00', '-03:00'), '%d/%m %H:%i') AS horario,
       DATE_FORMAT(CONVERT_TZ(holdExpiresAt, '+00:00', '-03:00'), '%d/%m %H:%i') AS expira
FROM Booking WHERE status = 'RESERVED' ORDER BY holdExpiresAt;


-- ---------------------------------------------------------------------
-- 7. Bloqueios (folgas, feriados) de hoje em diante
-- ---------------------------------------------------------------------
SELECT p.name AS profissional,
       DATE_FORMAT(CONVERT_TZ(t.startsAt, '+00:00', '-03:00'), '%d/%m/%Y %H:%i') AS inicio,
       DATE_FORMAT(CONVERT_TZ(t.endsAt,   '+00:00', '-03:00'), '%d/%m/%Y %H:%i') AS fim,
       t.reason AS motivo
FROM TimeOff t JOIN Professional p ON p.id = t.professionalId
WHERE t.endsAt >= UTC_TIMESTAMP()
ORDER BY t.startsAt;


-- =====================================================================
-- 8. ALTERA DADOS: cadastro da Podologia (Alessandra Neves)
--    Cria ou acerta: categoria Podologia, 6 serviços de 120 min a R$ 180,00,
--    a profissional ativa (renomeada para Alessandra Neves) ligada aos 6,
--    expediente de segunda a sábado, 09:00 às 21:00 (substitui o expediente atual dela).
--    Pode rodar mais de uma vez sem duplicar. Execute o bloco inteiro (F9).
-- =====================================================================
SET NAMES utf8mb4;
START TRANSACTION;

INSERT INTO Category (name, position)
  SELECT 'Podologia', 0 FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Category WHERE name = 'Podologia');
SET @cat := (SELECT id FROM Category WHERE name = 'Podologia');

INSERT INTO Professional (name, active)
  SELECT 'Alessandra Neves', 1 FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Professional WHERE active = 1);
SET @pro := (SELECT id FROM Professional WHERE active = 1 ORDER BY id LIMIT 1);
UPDATE Professional SET name = 'Alessandra Neves' WHERE id = @pro;

CREATE TEMPORARY TABLE novos (name VARCHAR(100), description TEXT) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO novos VALUES
 ('Tratamento de unha encravada', 'Avaliação e tratamento da unha encravada, com alívio da dor e orientação de cuidados.'),
 ('Controle de micose (unhas e pés)', 'Avaliação, limpeza e acompanhamento das unhas e da pele dos pés.'),
 ('Calos e calosidades', 'Remoção cuidadosa de calos e calosidades, com hidratação ao final.'),
 ('Fissuras (rachaduras)', 'Tratamento das rachaduras nos calcanhares e orientação para evitar que voltem.'),
 ('Cuidados especiais para diabéticos', 'Atendimento com cuidado redobrado para pés sensíveis, com avaliação e orientação preventiva.'),
 ('Prevenção e manutenção da saúde dos pés', 'Cuidado periódico: corte correto das unhas, avaliação e hidratação.');

INSERT INTO Service (categoryId, name, description, durationMin, priceCents, active)
  SELECT @cat, n.name, n.description, 120, 18000, 1 FROM novos n
  WHERE NOT EXISTS (SELECT 1 FROM Service s WHERE s.name = n.name);
UPDATE Service s JOIN novos n ON n.name = s.name
  SET s.categoryId = @cat, s.description = n.description, s.durationMin = 120, s.priceCents = 18000, s.active = 1;

INSERT IGNORE INTO ProfessionalService (professionalId, serviceId)
  SELECT @pro, s.id FROM Service s JOIN novos n ON n.name = s.name;

DELETE FROM Shift WHERE professionalId = @pro;
INSERT INTO Shift (professionalId, weekday, startMin, endMin) VALUES
 (@pro,1,540,1260),(@pro,2,540,1260),(@pro,3,540,1260),(@pro,4,540,1260),(@pro,5,540,1260),(@pro,6,540,1260);

DROP TEMPORARY TABLE novos;
COMMIT;
