CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
  student_name TEXT,
  guardian_email TEXT,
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

CREATE INDEX IF NOT EXISTS lessons_student_scheduled_idx ON lessons(student_id, scheduled_at DESC);
CREATE INDEX IF NOT EXISTS lessons_teacher_scheduled_idx ON lessons(teacher_id, scheduled_at DESC);
CREATE INDEX IF NOT EXISTS teacher_profiles_status_subject_idx ON teacher_profiles(status, subject);
