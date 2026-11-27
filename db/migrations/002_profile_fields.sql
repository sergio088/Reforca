-- Opcional: cole este arquivo no console SQL do Neon se quiser aplicar as colunas manualmente.
-- O servidor já executa db/schema.sql na inicialização, então normalmente não é necessário.
-- Este arquivo é idempotente: pode rodar quantas vezes quiser.

ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data BYTEA;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_content_type TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_updated_at TIMESTAMPTZ;

ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS headline TEXT NOT NULL DEFAULT '';
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS about TEXT NOT NULL DEFAULT '';
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT '';
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS experience_years INTEGER CHECK (experience_years >= 0);
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS video_intro_url TEXT NOT NULL DEFAULT '';
