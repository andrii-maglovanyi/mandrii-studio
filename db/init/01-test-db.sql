-- Runs once, when the database volume is first created, as POSTGRES_USER
-- (mandrii), who therefore owns it. Tests use this database; development uses
-- mandrii (POSTGRES_DB).
CREATE DATABASE mandrii_test;
