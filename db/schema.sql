CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
  student_name TEXT,
  guardian_email TEXT,
  avatar_data BYTEA,
  avatar_content_type TEXT,
  avatar_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS teacher_profiles (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL CHECK (subject IN ('Matemática', 'Português', 'Ciências', 'Inglês', 'História')),
  bio TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT 'Fundamental II',
  hourly_rate INTEGER NOT NULL DEFAULT 40 CHECK (hourly_rate BETWEEN 20 AND 500),
  availability TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'suspended')),
  headline TEXT NOT NULL DEFAULT '',
  about TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  experience_years INTEGER CHECK (experience_years >= 0),
  tags TEXT[] NOT NULL DEFAULT '{}',
  video_intro_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lessons (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES users(id),
  teacher_id BIGINT NOT NULL REFERENCES users(id),
  subject TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  request_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled_free', 'cancelled_late', 'completed')),
  payment_status TEXT NOT NULL DEFAULT 'pending_demo' CHECK (payment_status IN ('pending_demo', 'held_demo', 'released_demo', 'refunded_demo', 'late_fee_demo')),
  meeting_url TEXT NOT NULL,
  progress_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
  id BIGSERIAL PRIMARY KEY,
  lesson_id BIGINT NOT NULL UNIQUE REFERENCES lessons(id) ON DELETE CASCADE,
  author_id BIGINT NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reports (
  id BIGSERIAL PRIMARY KEY,
  teacher_id BIGINT NOT NULL REFERENCES users(id),
  reporter_id BIGINT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE INDEX IF NOT EXISTS lessons_student_scheduled_idx ON lessons(student_id, scheduled_at DESC);
CREATE INDEX IF NOT EXISTS lessons_teacher_scheduled_idx ON lessons(teacher_id, scheduled_at DESC);
CREATE INDEX IF NOT EXISTS teacher_profiles_status_subject_idx ON teacher_profiles(status, subject);
CREATE INDEX IF NOT EXISTS lesson_offers_public_idx ON lesson_offers(status, starts_at);

-- Migração idempotente: também funciona em bancos que já existiam antes destes campos.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data BYTEA;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_content_type TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_updated_at TIMESTAMPTZ;
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS headline TEXT NOT NULL DEFAULT '';
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS about TEXT NOT NULL DEFAULT '';
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT '';
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS experience_years INTEGER CHECK (experience_years >= 0);
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS video_intro_url TEXT NOT NULL DEFAULT '';
