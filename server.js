require('dotenv').config();

const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const app = express();
const port = Number(process.env.PORT || 3000);
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL ausente. Copie .env.example para .env e configure a conexão do Neon.');
  process.exit(1);
}

const pool = new Pool({ connectionString: databaseUrl, max: 5 });
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || sessionSecret.length < 32) {
  console.error('Configure SESSION_SECRET com pelo menos 32 caracteres no arquivo .env.');
  process.exit(1);
}

app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false);
app.use(express.json({ limit: '30kb' }));
app.use(express.urlencoded({ extended: false, limit: '30kb' }));
app.use(session({
  store: new PgSession({ pool, createTableIfMissing: true, tableName: 'user_sessions' }),
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));

const subjects = ['Matemática', 'Português', 'Ciências', 'Inglês', 'História'];
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const fail = (status, message) => Object.assign(new Error(message), { status });

async function currentUser(req) {
  if (!req.session.userId) return null;
  const { rows } = await pool.query(
    'SELECT id, name, email, role, student_name, guardian_email FROM users WHERE id = $1',
    [req.session.userId]
  );
  return rows[0] || null;
}

const requireAuth = asyncRoute(async (req, res, next) => {
  req.user = await currentUser(req);
  if (!req.user) throw fail(401, 'Entre na sua conta para continuar.');
  next();
});
const requireRole = (role) => [requireAuth, (req, res, next) => {
  if (req.user.role !== role) return next(fail(403, 'Seu perfil não tem acesso a esta ação.'));
  next();
}];

const demoUsers = [
  { name: 'Mariana Costa', email: 'mariana@reforca.demo', role: 'teacher', subject: 'Matemática', bio: 'Matemática com calma, exemplos e sem decoreba.', level: 'Ensino médio', hourlyRate: 50, availability: ['Noite', 'Tarde'] },
  { name: 'Rafael Almeida', email: 'rafael@reforca.demo', role: 'teacher', subject: 'Português', bio: 'Leitura, interpretação e escrita com aulas leves.', level: 'Fundamental II', hourlyRate: 48, availability: ['Tarde', 'Manhã'] },
  { name: 'Camila Ferreira', email: 'camila@reforca.demo', role: 'teacher', subject: 'Ciências', bio: 'Ciências e biologia conectadas ao dia a dia.', level: 'Fundamental II', hourlyRate: 50, availability: ['Noite', 'Manhã'] },
  { name: 'Lucas Martins', email: 'lucas@reforca.demo', role: 'teacher', subject: 'Inglês', bio: 'Conversação e gramática para ganhar confiança.', level: 'Ensino médio', hourlyRate: 60, availability: ['Noite', 'Tarde'] },
  { name: 'Ana Clara Lima', email: 'ana@reforca.demo', role: 'teacher', subject: 'História', bio: 'História com contexto e mapas para entender cada época.', level: 'Fundamental II', hourlyRate: 40, availability: ['Tarde', 'Noite'] },
  { name: 'Aluno Demonstração', email: 'aluno@reforca.demo', role: 'student', studentName: 'Estudante Demonstração' },
  { name: 'Curadoria Reforça', email: 'curadoria@reforca.demo', role: 'admin' }
];

async function seedDemoData() {
  const passwordHash = await bcrypt.hash('Reforca123!', 10);
  const ids = {};
  for (const demo of demoUsers) {
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, student_name, guardian_email)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [demo.name, demo.email, passwordHash, demo.role, demo.studentName || null, demo.role === 'student' ? 'responsavel@reforca.demo' : null]
    );
    ids[demo.email] = rows[0].id;
    if (demo.role === 'teacher') {
      await pool.query(
        `INSERT INTO teacher_profiles (user_id, subject, bio, level, hourly_rate, availability, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'verified')
         ON CONFLICT (user_id) DO NOTHING`,
        [rows[0].id, demo.subject, demo.bio, demo.level, demo.hourlyRate, demo.availability]
      );
    }
  }
  const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS count FROM lessons WHERE student_id = $1', [ids['aluno@reforca.demo']]);
  if (countRows[0].count === 0) {
    const mathId = ids['mariana@reforca.demo'];
    const past = await pool.query(
      `INSERT INTO lessons (student_id, teacher_id, subject, scheduled_at, request_note, status, payment_status, meeting_url, progress_summary)
       VALUES ($1, $2, 'Matemática', NOW() - INTERVAL '3 days', 'Revisão de equações do primeiro grau.', 'completed', 'released_demo', $3, 'Revisamos equações do primeiro grau e resolvemos exercícios de prática.') RETURNING id`,
      [ids['aluno@reforca.demo'], mathId, `https://meet.jit.si/ReforcaDemo-${crypto.randomUUID()}`]
    );
    await pool.query('INSERT INTO reviews (lesson_id, author_id, rating, comment) VALUES ($1, $2, 5, $3) ON CONFLICT (lesson_id) DO NOTHING', [past.rows[0].id, ids['aluno@reforca.demo'], 'Explicação clara e paciente.']);
    await pool.query(
      `INSERT INTO lessons (student_id, teacher_id, subject, scheduled_at, request_note, status, payment_status, meeting_url)
       VALUES ($1, $2, 'Matemática', NOW() + INTERVAL '2 days', 'Quero praticar funções.', 'accepted', 'held_demo', $3)`,
      [ids['aluno@reforca.demo'], mathId, `https://meet.jit.si/ReforcaDemo-${crypto.randomUUID()}`]
    );
  }
}

app.get('/api/me', asyncRoute(async (req, res) => res.json({ user: await currentUser(req) })));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const { name, email, password, role, studentName, guardianEmail, subject, bio, level, hourlyRate } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!String(name || '').trim() || !/^\S+@\S+\.\S+$/.test(normalizedEmail)) throw fail(400, 'Informe nome e e-mail válidos.');
  if (String(password || '').length < 8) throw fail(400, 'A senha precisa ter pelo menos 8 caracteres.');
  if (!['student', 'teacher'].includes(role)) throw fail(400, 'Escolha aluno/responsável ou professor.');
  if (role === 'student' && !/^\S+@\S+\.\S+$/.test(String(guardianEmail || '').trim())) throw fail(400, 'Informe o e-mail do responsável pelo aluno.');
  if (role === 'teacher' && !subjects.includes(subject)) throw fail(400, 'Escolha uma matéria válida.');
  const passwordHash = await bcrypt.hash(password, 10);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO users (name, email, password_hash, role, student_name, guardian_email)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, name, email, role, student_name, guardian_email`,
      [String(name).trim(), normalizedEmail, passwordHash, role, role === 'student' ? String(studentName || '').trim() || null : null, role === 'student' ? String(guardianEmail).trim().toLowerCase() : null]
    );
    const user = rows[0];
    if (role === 'teacher') {
      const price = Number(hourlyRate || 40);
      if (!Number.isInteger(price) || price < 20 || price > 500) throw fail(400, 'O preço deve ficar entre R$ 20 e R$ 500.');
      await client.query(
        `INSERT INTO teacher_profiles (user_id, subject, bio, level, hourly_rate, availability, status)
         VALUES ($1, $2, $3, $4, $5, ARRAY['Tarde']::text[], 'pending')`,
        [user.id, subject, String(bio || '').trim().slice(0, 500), level === 'Ensino médio' ? 'Ensino médio' : 'Fundamental II', price]
      );
    }
    await client.query('COMMIT');
    await new Promise((resolve, reject) => req.session.regenerate((err) => err ? reject(err) : resolve()));
    req.session.userId = user.id;
    res.status(201).json({ user, message: role === 'teacher' ? 'Cadastro feito. O perfil aparecerá após aprovação da curadoria.' : 'Conta criada.' });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') throw fail(409, 'Já existe uma conta com esse e-mail.');
    throw error;
  } finally {
    client.release();
  }
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const { rows } = await pool.query('SELECT id, name, email, password_hash, role, student_name, guardian_email FROM users WHERE email = $1', [email]);
  if (!rows[0] || !(await bcrypt.compare(String(req.body.password || ''), rows[0].password_hash))) throw fail(401, 'E-mail ou senha incorretos.');
  const user = rows[0];
  delete user.password_hash;
  await new Promise((resolve, reject) => req.session.regenerate((err) => err ? reject(err) : resolve()));
  req.session.userId = user.id;
  res.json({ user });
}));

app.post('/api/auth/logout', asyncRoute(async (req, res) => {
  if (req.session) await new Promise((resolve) => req.session.destroy(() => resolve()));
  res.clearCookie('connect.sid');
  res.json({ ok: true });
}));

app.get('/api/teachers', asyncRoute(async (req, res) => {
  const values = [];
  const conditions = ["p.status = 'verified'"];
  const add = (sql, value) => { values.push(value); conditions.push(sql.replace('?', `$${values.length}`)); };
  if (subjects.includes(req.query.subject)) add('p.subject = ?', req.query.subject);
  if (['Fundamental II', 'Ensino médio'].includes(req.query.level)) add('p.level = ?', req.query.level);
  if (['Manhã', 'Tarde', 'Noite'].includes(req.query.time)) add('? = ANY(p.availability)', req.query.time);
  if (Number(req.query.maxPrice) > 0) add('p.hourly_rate <= ?', Number(req.query.maxPrice));
  if (req.query.q) { values.push(`%${String(req.query.q).slice(0, 60)}%`); const n = values.length; conditions.push(`(u.name ILIKE $${n} OR p.subject ILIKE $${n} OR p.bio ILIKE $${n})`); }
  const { rows } = await pool.query(
    `SELECT u.id, u.name, p.subject, p.bio, p.level, p.hourly_rate, p.availability,
            COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0)::float AS rating,
            COUNT(r.id)::int AS review_count
     FROM teacher_profiles p JOIN users u ON u.id = p.user_id
     LEFT JOIN lessons l ON l.teacher_id = u.id AND l.status = 'completed'
     LEFT JOIN reviews r ON r.lesson_id = l.id
     WHERE ${conditions.join(' AND ')}
     GROUP BY u.id, p.user_id ORDER BY rating DESC, u.name`, values
  );
  res.json({ teachers: rows });
}));

app.post('/api/lessons', ...requireRole('student'), asyncRoute(async (req, res) => {
  const teacherId = Number(req.body.teacherId);
  const scheduledAt = new Date(req.body.scheduledAt);
  if (!Number.isSafeInteger(teacherId) || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now() + 60 * 60 * 1000) throw fail(400, 'Escolha um horário futuro, com pelo menos uma hora de antecedência.');
  const { rows: teacherRows } = await pool.query(
    `SELECT u.id, p.subject FROM users u JOIN teacher_profiles p ON p.user_id = u.id WHERE u.id = $1 AND p.status = 'verified'`, [teacherId]
  );
  if (!teacherRows[0]) throw fail(404, 'Este professor não está disponível.');
  const meetingUrl = `https://meet.jit.si/ReforcaDemo-${crypto.randomUUID()}`;
  const { rows } = await pool.query(
    `INSERT INTO lessons (student_id, teacher_id, subject, scheduled_at, request_note, meeting_url)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, scheduled_at, status, payment_status`,
    [req.user.id, teacherId, teacherRows[0].subject, scheduledAt, String(req.body.note || '').trim().slice(0, 1000), meetingUrl]
  );
  res.status(201).json({ lesson: { ...rows[0], meeting_url: meetingUrl } });
}));

app.get('/api/dashboard', ...requireAuth, asyncRoute(async (req, res) => {
  if (req.user.role === 'admin') {
    const [pending, reports] = await Promise.all([
      pool.query(`SELECT u.id, u.name, u.email, p.subject, p.bio, p.hourly_rate, p.created_at FROM teacher_profiles p JOIN users u ON u.id = p.user_id WHERE p.status = 'pending' ORDER BY p.created_at`),
      pool.query(`SELECT r.id, r.reason, r.status, r.created_at, u.name AS teacher_name, u.id AS teacher_id, reporter.name AS reporter_name FROM reports r JOIN users u ON u.id = r.teacher_id JOIN users reporter ON reporter.id = r.reporter_id ORDER BY r.created_at DESC LIMIT 50`)
    ]);
    return res.json({ user: req.user, pendingTeachers: pending.rows, reports: reports.rows });
  }
  if (req.user.role === 'teacher') {
    const [profile, lessons] = await Promise.all([
      pool.query('SELECT subject, bio, level, hourly_rate, availability, status FROM teacher_profiles WHERE user_id = $1', [req.user.id]),
      pool.query(`SELECT l.*, u.name AS student_name, u.student_name AS learner_name, u.email AS student_email, r.rating, r.comment AS review_comment
                  FROM lessons l JOIN users u ON u.id = l.student_id LEFT JOIN reviews r ON r.lesson_id = l.id
                  WHERE l.teacher_id = $1 ORDER BY l.scheduled_at DESC`, [req.user.id])
    ]);
    return res.json({ user: req.user, profile: profile.rows[0] || null, lessons: lessons.rows });
  }
  const { rows } = await pool.query(
    `SELECT l.*, u.name AS teacher_name, p.hourly_rate, r.rating, r.comment AS review_comment
     FROM lessons l JOIN users u ON u.id = l.teacher_id JOIN teacher_profiles p ON p.user_id = u.id
     LEFT JOIN reviews r ON r.lesson_id = l.id WHERE l.student_id = $1 ORDER BY l.scheduled_at DESC`, [req.user.id]
  );
  res.json({ user: req.user, lessons: rows });
}));

app.patch('/api/profile', ...requireRole('teacher'), asyncRoute(async (req, res) => {
  const { bio, hourlyRate, level, availability } = req.body;
  const price = Number(hourlyRate);
  if (!Number.isInteger(price) || price < 20 || price > 500) throw fail(400, 'O preço deve ficar entre R$ 20 e R$ 500.');
  const times = Array.isArray(availability) ? availability.filter((x) => ['Manhã', 'Tarde', 'Noite'].includes(x)) : [];
  const { rows } = await pool.query(
    `UPDATE teacher_profiles SET bio = $2, hourly_rate = $3, level = $4, availability = $5
     WHERE user_id = $1 RETURNING subject, bio, hourly_rate, level, availability, status`,
    [req.user.id, String(bio || '').trim().slice(0, 500), price, level === 'Ensino médio' ? 'Ensino médio' : 'Fundamental II', times]
  );
  res.json({ profile: rows[0] });
}));

app.patch('/api/lessons/:id/action', ...requireAuth, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await pool.query('SELECT * FROM lessons WHERE id = $1', [id]);
  const lesson = rows[0];
  if (!lesson) throw fail(404, 'Aula não encontrada.');
  const action = req.body.action;
  if (action === 'accept' || action === 'decline' || action === 'complete' || action === 'hold_demo') {
    if (req.user.role !== 'teacher' || String(lesson.teacher_id) !== String(req.user.id)) throw fail(403, 'Apenas o professor desta aula pode fazer isso.');
    if (action === 'accept' || action === 'decline') {
      if (lesson.status !== 'pending') throw fail(409, 'Este pedido já foi respondido.');
      const status = action === 'accept' ? 'accepted' : 'declined';
      const payment = action === 'decline' ? 'refunded_demo' : lesson.payment_status;
      await pool.query('UPDATE lessons SET status = $2, payment_status = $3 WHERE id = $1', [id, status, payment]);
    } else if (action === 'complete') {
      if (lesson.status !== 'accepted') throw fail(409, 'Aceite a aula antes de marcá-la como concluída.');
      await pool.query("UPDATE lessons SET status = 'completed', payment_status = CASE WHEN payment_status = 'held_demo' THEN 'released_demo' ELSE payment_status END WHERE id = $1", [id]);
    } else {
      if (lesson.status !== 'accepted' || lesson.payment_status !== 'pending_demo') throw fail(409, 'A aula precisa estar aceita e aguardando o pagamento demonstrativo.');
      await pool.query("UPDATE lessons SET payment_status = 'held_demo' WHERE id = $1", [id]);
    }
  } else if (action === 'cancel') {
    if (req.user.role !== 'student' || String(lesson.student_id) !== String(req.user.id)) throw fail(403, 'Apenas o aluno desta aula pode cancelar.');
    if (!['pending', 'accepted'].includes(lesson.status)) throw fail(409, 'Esta aula não pode mais ser cancelada.');
    const free = new Date(lesson.scheduled_at).getTime() - Date.now() >= 12 * 60 * 60 * 1000;
    await pool.query('UPDATE lessons SET status = $2, payment_status = $3 WHERE id = $1', [id, free ? 'cancelled_free' : 'cancelled_late', free ? 'refunded_demo' : 'late_fee_demo']);
  } else {
    throw fail(400, 'Ação inválida.');
  }
  res.json({ ok: true });
}));

app.patch('/api/lessons/:id/summary', ...requireRole('teacher'), asyncRoute(async (req, res) => {
  const summary = String(req.body.summary || '').trim();
  if (!summary || summary.length > 1000) throw fail(400, 'Escreva um resumo de até 1.000 caracteres.');
  const { rows } = await pool.query(
    `UPDATE lessons SET progress_summary = $3 WHERE id = $1 AND teacher_id = $2 AND status = 'completed' RETURNING id`,
    [Number(req.params.id), req.user.id, summary]
  );
  if (!rows[0]) throw fail(404, 'Conclua uma aula sua antes de registrar o resumo.');
  res.json({ ok: true });
}));

app.post('/api/lessons/:id/review', ...requireRole('student'), asyncRoute(async (req, res) => {
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw fail(400, 'Escolha uma nota de 1 a 5.');
  const { rows } = await pool.query("SELECT id FROM lessons WHERE id = $1 AND student_id = $2 AND status = 'completed'", [Number(req.params.id), req.user.id]);
  if (!rows[0]) throw fail(404, 'Só é possível avaliar uma aula concluída da sua conta.');
  try {
    await pool.query('INSERT INTO reviews (lesson_id, author_id, rating, comment) VALUES ($1, $2, $3, $4)', [rows[0].id, req.user.id, rating, String(req.body.comment || '').trim().slice(0, 500)]);
  } catch (error) {
    if (error.code === '23505') throw fail(409, 'Esta aula já foi avaliada.');
    throw error;
  }
  res.status(201).json({ ok: true });
}));

app.post('/api/teachers/:id/report', ...requireRole('student'), asyncRoute(async (req, res) => {
  const teacherId = Number(req.params.id);
  const reason = String(req.body.reason || '').trim().slice(0, 500);
  if (reason.length < 4) throw fail(400, 'Descreva brevemente o motivo da denúncia.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query("UPDATE teacher_profiles SET status = 'suspended' WHERE user_id = $1 AND status = 'verified' RETURNING user_id", [teacherId]);
    if (!result.rows[0]) throw fail(404, 'Professor não encontrado ou já suspenso.');
    await client.query('INSERT INTO reports (teacher_id, reporter_id, reason) VALUES ($1, $2, $3)', [teacherId, req.user.id, reason]);
    await client.query("UPDATE lessons SET status = 'cancelled_free', payment_status = 'refunded_demo' WHERE teacher_id = $1 AND status IN ('pending', 'accepted') AND scheduled_at > NOW()", [teacherId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
  res.status(201).json({ ok: true, message: 'Perfil suspenso e enviado à curadoria.' });
}));

app.patch('/api/admin/teachers/:id', ...requireRole('admin'), asyncRoute(async (req, res) => {
  const status = req.body.status;
  if (!['verified', 'suspended'].includes(status)) throw fail(400, 'Status inválido.');
  const { rows } = await pool.query('UPDATE teacher_profiles SET status = $2 WHERE user_id = $1 RETURNING user_id', [Number(req.params.id), status]);
  if (!rows[0]) throw fail(404, 'Perfil não encontrado.');
  res.json({ ok: true });
}));

app.patch('/api/admin/reports/:id', ...requireRole('admin'), asyncRoute(async (req, res) => {
  await pool.query("UPDATE reports SET status = 'reviewed' WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Rota da API não encontrada.' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === '23505') return res.status(409).json({ error: 'Este registro já existe.' });
  console.error(error);
  res.status(error.status || 500).json({ error: error.status ? error.message : 'Ocorreu um erro interno.' });
});

async function start() {
  const schema = await fs.readFile(path.join(__dirname, 'db', 'schema.sql'), 'utf8');
  await pool.query(schema);
  await seedDemoData();
  app.listen(port, () => console.log(`Reforça disponível em http://localhost:${port}`));
}

start().catch((error) => {
  console.error('Não foi possível iniciar o Reforça. Verifique DATABASE_URL e se o schema foi criado no Neon.', error.message);
  process.exit(1);
});
