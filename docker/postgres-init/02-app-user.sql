-- Приложение подключается этим пользователем (не postgres).
-- Не суперюзер: не может выполнять CREATE EXTENSION, COPY ... PROGRAM,
-- DROP DATABASE и т.п. Принцип наименьших привилегий.
CREATE USER booking WITH PASSWORD 'booking' CREATEDB;
GRANT ALL PRIVILEGES ON DATABASE booking TO booking;
GRANT ALL ON SCHEMA public TO booking;