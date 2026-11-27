-- Opcional: cole no console SQL do Neon se quiser criar a tabela de anúncios manualmente.
-- O servidor já aplica db/schema.sql na inicialização; este arquivo é só alternativa.
-- Idempotente: pode rodar quantas vezes quiser.

CREATE TABLE IF NOT EXISTS lesson_offers (
  id BIGSERIAL PRIMARY KEY,
  teacher_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject TEXT NOT NULL CHECK (subject IN ('Matemática', 'Português', 'Ciências', 'Inglês', 'História')),
  level TEXT NOT NULL CHECK (level IN ('Fundamental II', 'Ensino médio')),
  starts_at TIMESTAMPTZ NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 50 CHECK (duration_min BETWEEN 15 AND 180),
  price INTEGER NOT NULL CHECK (price BETWEEN 20 AND 500),
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE lessons ADD COLUMN IF NOT EXISTS offer_id BIGINT REFERENCES lesson_offers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS lesson_offers_public_idx ON lesson_offers(status, starts_at);
