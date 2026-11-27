require('dotenv').config();

const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { normalizeEmail, isEmail, validPrice, validDuration, parseTags, isHttpsUrl, detectImageType } = require('./lib/validation');
const { buildMonthlyRevenue, summarizeRevenue } = require('./lib/revenue');

const rootDir = process.env.VERCEL ? process.cwd() : __dirname;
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
app.use(express.static(path.join(rootDir, 'public')));

const subjects = ['Matemática', 'Português', 'Ciências', 'Inglês', 'História'];
const feeFromEnv = Number(process.env.PLATFORM_FEE_RATE ?? 0.15);
const platformFeeRate = Number.isFinite(feeFromEnv) && feeFromEnv >= 0 && feeFromEnv < 1 ? feeFromEnv : 0.15;
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const fail = (status, message) => Object.assign(new Error(message), { status });

function readCookie(req, name) {
  const entry = String(req.headers.cookie || '').split(';').map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}

const rateBuckets = new Map();
function rateLimit({ windowMs, max, prefix }) {
  return (req, res, next) => {
    const key = `${prefix}:${req.ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > bucket.resetAt) { bucket.count = 0; bucket.resetAt = now + windowMs; }
    bucket.count += 1;
    rateBuckets.set(key, bucket);
    if (rateBuckets.size > 1000) {
      for (const [storedKey, value] of rateBuckets) if (now > value.resetAt) rateBuckets.delete(storedKey);
    }
    if (bucket.count > max) {
      res.set('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Muitas tentativas. Aguarde um momento e tente novamente.' });
    }
    next();
  };
}
const authRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, prefix: 'auth' });

app.get('/api/csrf', (req, res) => {
  let token = readCookie(req, 'csrf_token');
  if (!token) {
    token = crypto.randomBytes(24).toString('hex');
    res.cookie('csrf_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });
  }
  res.json({ csrfToken: token });
});

app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const cookieToken = readCookie(req, 'csrf_token');
  const headerToken = req.get('x-csrf-token');
  if (!cookieToken || !headerToken || cookieToken !== headerToken) return res.status(403).json({ error: 'CSRF inválido. Recarregue a página e tente novamente.' });
  next();
});

let readyPromise = null;
function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      const schema = await fs.readFile(path.join(rootDir, 'db', 'schema.sql'), 'utf8');
      await pool.query(schema);
      await seedDemoData();
    })();
  }
  return readyPromise;
}

app.use('/api', (req, res, next) => {
  ensureReady().then(() => next()).catch(next);
});

async function currentUser(req) {
  if (!req.session.userId) return null;
  const { rows } = await pool.query(
    'SELECT id, name, email, role, student_name, guardian_email, (avatar_data IS NOT NULL) AS has_avatar FROM users WHERE id = $1',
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
  { name: 'Mariana Costa', email: 'mariana@reforca.demo', role: 'teacher', subject: 'Matemática', bio: 'Matemática com calma, exemplos e sem decoreba.', headline: 'Equações, funções e geometria sem medo', about: 'Sou professora de matemática há 8 anos e acredito que ninguém nasce “ruim de conta”. Começo cada aula descobrindo onde a dúvida apareceu e monto exercícios curtos, com exemplos do dia a dia. Trabalho do básico ao ensino médio, sempre com paciência e feedback claro para a família.', city: 'Guarulhos, SP', experienceYears: 8, tags: ['Álgebra', 'Geometria', 'Funções'], level: 'Ensino médio', hourlyRate: 50, availability: ['Noite', 'Tarde'] },
  { name: 'Rafael Almeida', email: 'rafael@reforca.demo', role: 'teacher', subject: 'Português', bio: 'Leitura, interpretação e escrita com aulas leves.', headline: 'Redação e interpretação com prática de verdade', about: 'Acompanho estudantes do Fundamental II na leitura e na escrita. Em vez de decorar regras, treinamos textos curtos, mapas de argumentação e revisão em voz alta. O objetivo é chegar na prova sabendo explicar o próprio raciocínio.', city: 'Guarulhos, SP', experienceYears: 6, tags: ['Redação', 'Gramática', 'Interpretação'], level: 'Fundamental II', hourlyRate: 48, availability: ['Tarde', 'Manhã'] },
  { name: 'Camila Ferreira', email: 'camila@reforca.demo', role: 'teacher', subject: 'Ciências', bio: 'Ciências e biologia conectadas ao dia a dia.', headline: 'Biologia e ciências com exemplos do cotidiano', about: 'Minhas aulas ligam o conteúdo do livro ao que o estudante vê fora dele: corpo humano, meio ambiente e experimentos simples. Gosto de usar desenhos e perguntas para transformar decorativa em compreensão.', city: 'Guarulhos, SP', experienceYears: 5, tags: ['Biologia', 'Meio ambiente', 'Experimentos'], level: 'Fundamental II', hourlyRate: 50, availability: ['Noite', 'Manhã'] },
  { name: 'Lucas Martins', email: 'lucas@reforca.demo', role: 'teacher', subject: 'Inglês', bio: 'Conversação e gramática para ganhar confiança.', headline: 'Conversação e gramática para ganhar confiança', about: 'Trabalho com leitura, conversação e gramática em pequenos passos. A aula começa com uma situação real — apresentação, viagem, texto da escola — e a gramática aparece como ferramenta, não como lista de regras.', city: 'São Paulo, SP', experienceYears: 7, tags: ['Conversação', 'Gramática', 'Leitura'], level: 'Ensino médio', hourlyRate: 60, availability: ['Noite', 'Tarde'] },
  { name: 'Ana Clara Lima', email: 'ana@reforca.demo', role: 'teacher', subject: 'História', bio: 'História com contexto e mapas para entender cada época.', headline: 'História com contexto, mapas e conversa', about: 'Gosto de começar pela pergunta “por que isso aconteceu?”. Usamos linhas do tempo, mapas e fontes curtas para que o estudante entenda o processo histórico em vez de memorizar datas soltas.', city: 'Guarulhos, SP', experienceYears: 4, tags: ['Brasil', 'História geral', 'Mapas'], level: 'Fundamental II', hourlyRate: 40, availability: ['Tarde', 'Noite'] },
  { name: 'Aluno Demonstração', email: 'aluno@reforca.demo', role: 'student', studentName: 'Estudante Demonstração' }
];

async function seedDemoData() {
  const passwordHash = await bcrypt.hash('Reforca123!', 10);
  // Desativa a antiga conta demo de curadoria em bancos já existentes.
  // Administradores reais só vêm de ADMIN_EMAIL no .env ou do script create-admin.
  await pool.query(
    `UPDATE users SET role = 'student', password_hash = $1
     WHERE email = 'curadoria@reforca.demo' AND role = 'admin'`,
    [await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)]
  );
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
      await pool.query(
        `UPDATE teacher_profiles
         SET headline = COALESCE(NULLIF(headline, ''), $2),
             about = COALESCE(NULLIF(about, ''), $3),
             city = COALESCE(NULLIF(city, ''), $4),
             experience_years = COALESCE(experience_years, $5),
             tags = CASE WHEN cardinality(tags) = 0 THEN $6::text[] ELSE tags END
         WHERE user_id = $1`,
        [rows[0].id, demo.headline, demo.about, demo.city, demo.experienceYears, demo.tags]
      );
    }
  }
  const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = String(process.env.ADMIN_PASSWORD || '');
  if (adminEmail && adminPassword.length >= 8) {
    const adminName = String(process.env.ADMIN_NAME || '').trim() || 'Curadoria Reforça';
    const adminHash = await bcrypt.hash(adminPassword, 10);
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = 'admin'`,
      [adminName, adminEmail, adminHash]
    );
  } else if (adminEmail || adminPassword) {
    console.warn('ADMIN_EMAIL/ADMIN_PASSWORD incompletos: informe e-mail e senha com pelo menos 8 caracteres para criar o admin inicial.');
  }
  const mathId = ids['mariana@reforca.demo'];
  const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS count FROM lessons WHERE student_id = $1', [ids['aluno@reforca.demo']]);
  if (countRows[0].count === 0) {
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
  const { rows: offerCount } = await pool.query('SELECT COUNT(*)::int AS count FROM lesson_offers');
  if (offerCount[0].count === 0) {
    await pool.query(
      `INSERT INTO lesson_offers (teacher_id, title, subject, level, starts_at, duration_min, price, description)
       VALUES ($1, 'Revisão de equações do 1º grau', 'Matemática', 'Ensino médio', NOW() + INTERVAL '4 days', 50, 45, 'Vamos desmontar equações passo a passo e resolver exemplos parecidos com os da prova. Traga uma dúvida específica se quiser.'),
              ($2, 'Conversação: como se apresentar em inglês', 'Inglês', 'Ensino médio', NOW() + INTERVAL '6 days', 60, 60, 'Uma aula prática de conversação com apresentações, perguntas e correção gentil de pronúncia.')`,
      [mathId, ids['lucas@reforca.demo']]
    );
  }
}

app.get('/api/me', asyncRoute(async (req, res) => res.json({ user: await currentUser(req) })));

app.post('/api/auth/register', authRateLimit, asyncRoute(async (req, res) => {
  const { name, email, password, role, studentName, guardianEmail, subject, bio, level, hourlyRate } = req.body;
  const normalizedEmail = normalizeEmail(email);
  if (!String(name || '').trim() || !isEmail(normalizedEmail)) throw fail(400, 'Informe nome e e-mail válidos.');
  if (String(password || '').length < 8) throw fail(400, 'A senha precisa ter pelo menos 8 caracteres.');
  if (!['student', 'teacher'].includes(role)) throw fail(400, 'Escolha aluno/responsável ou professor.');
  if (role === 'student' && !isEmail(guardianEmail)) throw fail(400, 'Informe o e-mail do responsável pelo aluno.');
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
      if (!validPrice(price)) throw fail(400, 'O preço deve ficar entre R$ 20 e R$ 500.');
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

app.post('/api/auth/login', authRateLimit, asyncRoute(async (req, res) => {
  const email = normalizeEmail(req.body.email);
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
  const conditions = ["p.status = 'verified'", "u.role = 'teacher'"];
  const add = (sql, value) => { values.push(value); conditions.push(sql.replace('?', `$${values.length}`)); };
  if (subjects.includes(req.query.subject)) add('p.subject = ?', req.query.subject);
  if (['Fundamental II', 'Ensino médio'].includes(req.query.level)) add('p.level = ?', req.query.level);
  if (['Manhã', 'Tarde', 'Noite'].includes(req.query.time)) add('? = ANY(p.availability)', req.query.time);
  if (Number(req.query.maxPrice) > 0) add('p.hourly_rate <= ?', Number(req.query.maxPrice));
  if (req.query.q) { values.push(`%${String(req.query.q).slice(0, 60)}%`); const n = values.length; conditions.push(`(u.name ILIKE $${n} OR p.subject ILIKE $${n} OR p.bio ILIKE $${n} OR p.headline ILIKE $${n} OR p.city ILIKE $${n})`); }
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.avatar_content_type IS NOT NULL AS has_avatar,
            p.subject, p.bio, p.headline, p.city, p.tags, p.experience_years, p.level, p.hourly_rate, p.availability,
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
  const scheduledAt = new Date(req.body.scheduledAt);
  if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now() + 60 * 60 * 1000) throw fail(400, 'Escolha um horário futuro, com pelo menos uma hora de antecedência.');
  const offerId = req.body.offerId ? Number(req.body.offerId) : null;
  let teacherId = Number(req.body.teacherId);
  let subjectFromOffer = null;
  if (offerId) {
    if (!Number.isSafeInteger(offerId)) throw fail(400, 'Anúncio inválido.');
    const { rows: offerRows } = await pool.query(
      `SELECT o.teacher_id, o.subject FROM lesson_offers o
       JOIN teacher_profiles p ON p.user_id = o.teacher_id
       WHERE o.id = $1 AND o.status = 'open' AND p.status = 'verified'`, [offerId]
    );
    if (!offerRows[0]) throw fail(404, 'Este anúncio não está mais disponível.');
    teacherId = Number(offerRows[0].teacher_id);
    subjectFromOffer = offerRows[0].subject;
  }
  if (!Number.isSafeInteger(teacherId)) throw fail(400, 'Professor inválido.');
  const { rows: teacherRows } = await pool.query(
    `SELECT u.id, p.subject FROM users u JOIN teacher_profiles p ON p.user_id = u.id WHERE u.id = $1 AND u.role = 'teacher' AND p.status = 'verified'`, [teacherId]
  );
  if (!teacherRows[0]) throw fail(404, 'Este professor não está disponível.');
  const { rows: conflicts } = await pool.query(
    `SELECT id FROM lessons WHERE teacher_id = $1 AND status IN ('pending', 'accepted')
     AND ABS(EXTRACT(EPOCH FROM (scheduled_at - $2::timestamptz))) < 1800 LIMIT 1`, [teacherId, scheduledAt]
  );
  if (conflicts[0]) throw fail(409, 'O professor já tem uma aula nesse horário. Escolha outro horário.');
  const meetingUrl = `https://meet.jit.si/ReforcaDemo-${crypto.randomUUID()}`;
  const { rows } = await pool.query(
    `INSERT INTO lessons (student_id, teacher_id, subject, scheduled_at, request_note, meeting_url, offer_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, scheduled_at, status, payment_status`,
    [req.user.id, teacherId, subjectFromOffer || teacherRows[0].subject, scheduledAt, String(req.body.note || '').trim().slice(0, 1000), meetingUrl, offerId]
  );
  res.status(201).json({ lesson: { ...rows[0], meeting_url: meetingUrl } });
}));

app.get('/api/dashboard', requireAuth, asyncRoute(async (req, res) => {
  if (req.user.role === 'admin') {
    const [pending, reports] = await Promise.all([
      pool.query(`SELECT u.id, u.name, u.email, p.subject, p.bio, p.hourly_rate, p.created_at FROM teacher_profiles p JOIN users u ON u.id = p.user_id WHERE p.status = 'pending' ORDER BY p.created_at`),
      pool.query(`SELECT r.id, r.reason, r.status, r.created_at, u.name AS teacher_name, u.id AS teacher_id, reporter.name AS reporter_name FROM reports r JOIN users u ON u.id = r.teacher_id JOIN users reporter ON reporter.id = r.reporter_id ORDER BY r.created_at DESC LIMIT 50`)
    ]);
    return res.json({ user: req.user, pendingTeachers: pending.rows, reports: reports.rows });
  }
  if (req.user.role === 'teacher') {
    const [profile, lessons, offers] = await Promise.all([
      pool.query('SELECT subject, bio, headline, about, city, experience_years, tags, video_intro_url, level, hourly_rate, availability, status FROM teacher_profiles WHERE user_id = $1', [req.user.id]),
      pool.query(`SELECT l.*, u.name AS student_name, u.student_name AS learner_name, u.email AS student_email, r.rating, r.comment AS review_comment
                  FROM lessons l JOIN users u ON u.id = l.student_id LEFT JOIN reviews r ON r.lesson_id = l.id
                  WHERE l.teacher_id = $1 ORDER BY l.scheduled_at DESC`, [req.user.id]),
      pool.query('SELECT * FROM lesson_offers WHERE teacher_id = $1 ORDER BY starts_at DESC', [req.user.id])
    ]);
    return res.json({ user: req.user, profile: profile.rows[0] || null, lessons: lessons.rows, offers: offers.rows });
  }
  const { rows } = await pool.query(
    `SELECT l.*, u.name AS teacher_name, p.hourly_rate, r.rating, r.comment AS review_comment
     FROM lessons l JOIN users u ON u.id = l.teacher_id JOIN teacher_profiles p ON p.user_id = u.id
     LEFT JOIN reviews r ON r.lesson_id = l.id WHERE l.student_id = $1 ORDER BY l.scheduled_at DESC`, [req.user.id]
  );
  res.json({ user: req.user, lessons: rows });
}));

app.patch('/api/profile', ...requireRole('teacher'), asyncRoute(async (req, res) => {
  const { bio, about, headline, city, experienceYears, tags, videoIntroUrl, hourlyRate, level, availability } = req.body;
  const price = Number(hourlyRate);
  if (!validPrice(price)) throw fail(400, 'O preço deve ficar entre R$ 20 e R$ 500.');
  const times = Array.isArray(availability) ? availability.filter((x) => ['Manhã', 'Tarde', 'Noite'].includes(x)) : [];
  const cleanTags = parseTags(tags);
  const years = experienceYears === '' || experienceYears === null || experienceYears === undefined
    ? null
    : Number(experienceYears);
  if (years !== null && (!Number.isInteger(years) || years < 0 || years > 60)) throw fail(400, 'Informe anos de experiência entre 0 e 60.');
  const videoUrl = String(videoIntroUrl || '').trim().slice(0, 500);
  if (videoUrl && !isHttpsUrl(videoUrl)) throw fail(400, 'O vídeo de apresentação deve ser uma URL HTTPS válida.');
  const { rows } = await pool.query(
    `UPDATE teacher_profiles
     SET bio = $2, about = $3, headline = $4, city = $5, experience_years = $6,
         tags = $7::text[], video_intro_url = $8, hourly_rate = $9, level = $10, availability = $11
     WHERE user_id = $1
     RETURNING subject, bio, headline, about, city, experience_years, tags, video_intro_url, level, hourly_rate, availability, status`,
    [
      req.user.id,
      String(bio || '').trim().slice(0, 500),
      String(about || '').trim().slice(0, 2000),
      String(headline || '').trim().slice(0, 120),
      String(city || '').trim().slice(0, 80),
      years,
      cleanTags,
      videoUrl,
      price,
      level === 'Ensino médio' ? 'Ensino médio' : 'Fundamental II',
      times
    ]
  );
  res.json({ profile: rows[0] });
}));

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return cb(null, true);
    cb(Object.assign(new Error('Use uma imagem JPG, PNG ou WebP.'), { status: 400 }));
  }
});

app.get('/api/profile/avatar/:id', asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id)) throw fail(400, 'Perfil inválido.');
  const { rows } = await pool.query("SELECT avatar_data, avatar_content_type FROM users WHERE id = $1 AND role IN ('teacher', 'admin')", [id]);
  if (!rows[0]?.avatar_data) throw fail(404, 'Este perfil ainda não tem foto.');
  res.set('Cache-Control', 'public, max-age=3600');
  res.type(rows[0].avatar_content_type).send(rows[0].avatar_data);
}));

app.post('/api/profile/avatar', requireAuth, avatarUpload.single('avatar'), asyncRoute(async (req, res) => {
  if (!['teacher', 'admin'].includes(req.user.role)) throw fail(403, 'Somente professores e curadoria podem enviar foto pública.');
  if (!req.file) throw fail(400, 'Escolha uma imagem para enviar.');
  const detected = detectImageType(req.file.buffer);
  if (!detected || detected !== req.file.mimetype) throw fail(400, 'Arquivo inválido: envie uma imagem JPG, PNG ou WebP de verdade.');
  await pool.query(
    'UPDATE users SET avatar_data = $2, avatar_content_type = $3, avatar_updated_at = NOW() WHERE id = $1',
    [req.user.id, req.file.buffer, detected]
  );
  res.json({ hasAvatar: true, message: 'Foto atualizada.' });
}));

app.delete('/api/profile/avatar', requireAuth, asyncRoute(async (req, res) => {
  if (!['teacher', 'admin'].includes(req.user.role)) throw fail(403, 'Somente professores e curadoria podem alterar foto pública.');
  await pool.query('UPDATE users SET avatar_data = NULL, avatar_content_type = NULL, avatar_updated_at = NULL WHERE id = $1', [req.user.id]);
  res.json({ hasAvatar: false, message: 'Foto removida.' });
}));

app.get('/api/teachers/:id', asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id)) throw fail(400, 'Professor inválido.');
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.avatar_content_type IS NOT NULL AS has_avatar,
            p.subject, p.bio, p.headline, p.about, p.city, p.experience_years, p.tags,
            p.level, p.hourly_rate, p.availability, p.video_intro_url,
            COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0)::float AS rating,
            COUNT(r.id)::int AS review_count
     FROM users u JOIN teacher_profiles p ON p.user_id = u.id
     LEFT JOIN lessons l ON l.teacher_id = u.id AND l.status = 'completed'
     LEFT JOIN reviews r ON r.lesson_id = l.id
     WHERE u.id = $1 AND u.role = 'teacher' AND p.status = 'verified'
     GROUP BY u.id, p.user_id`, [id]
  );
  if (!rows[0]) throw fail(404, 'Professor não encontrado.');
  const { rows: reviews } = await pool.query(
    `SELECT r.rating, r.comment, r.created_at FROM reviews r
     JOIN lessons l ON l.id = r.lesson_id WHERE l.teacher_id = $1 ORDER BY r.created_at DESC LIMIT 20`, [id]
  );
  res.json({ teacher: { ...rows[0], reviews } });
}));

app.get('/api/offers', asyncRoute(async (req, res) => {
  const values = [];
  const conditions = ["o.status = 'open'", 'o.starts_at > NOW()'];
  const add = (sql, value) => { values.push(value); conditions.push(sql.replace('?', `$${values.length}`)); };
  if (subjects.includes(req.query.subject)) add('o.subject = ?', req.query.subject);
  if (['Fundamental II', 'Ensino médio'].includes(req.query.level)) add('o.level = ?', req.query.level);
  const timeRanges = { Manhã: [6, 12], Tarde: [12, 18], Noite: [18, 24] };
  const range = timeRanges[req.query.time];
  if (range) {
    add("EXTRACT(HOUR FROM (o.starts_at AT TIME ZONE 'America/Sao_Paulo')) >= ?", range[0]);
    add("EXTRACT(HOUR FROM (o.starts_at AT TIME ZONE 'America/Sao_Paulo')) < ?", range[1]);
  }
  if (Number(req.query.maxPrice) > 0) add('o.price <= ?', Number(req.query.maxPrice));
  if (req.query.q) {
    values.push(`%${String(req.query.q).slice(0, 60)}%`);
    const n = values.length;
    conditions.push(`(o.title ILIKE $${n} OR o.description ILIKE $${n} OR u.name ILIKE $${n} OR o.subject ILIKE $${n})`);
  }
  const { rows } = await pool.query(
    `SELECT o.id, o.teacher_id, o.title, o.subject, o.level, o.starts_at, o.duration_min,
            o.price, o.description, u.name AS teacher_name,
            u.avatar_content_type IS NOT NULL AS has_avatar
     FROM lesson_offers o
     JOIN users u ON u.id = o.teacher_id
     JOIN teacher_profiles p ON p.user_id = u.id AND p.status = 'verified' AND u.role = 'teacher'
     WHERE ${conditions.join(' AND ')}
     ORDER BY o.starts_at`, values
  );
  res.json({ offers: rows });
}));

app.post('/api/offers', ...requireRole('teacher'), asyncRoute(async (req, res) => {
  const { rows: profileRows } = await pool.query('SELECT subject, status FROM teacher_profiles WHERE user_id = $1', [req.user.id]);
  if (!profileRows[0] || profileRows[0].status !== 'verified') throw fail(403, 'Seu perfil precisa ser aprovado pela curadoria antes de anunciar aulas.');
  const title = String(req.body.title || '').trim().slice(0, 120);
  const startsAt = new Date(req.body.startsAt);
  const duration = Number(req.body.durationMin);
  const price = Number(req.body.price);
  const level = ['Fundamental II', 'Ensino médio'].includes(req.body.level) ? req.body.level : 'Fundamental II';
  if (title.length < 5) throw fail(400, 'Dê um título com pelo menos 5 caracteres.');
  if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() < Date.now() + 60 * 60 * 1000) throw fail(400, 'Escolha um horário futuro, com pelo menos uma hora de antecedência.');
  if (!validDuration(duration)) throw fail(400, 'A duração deve ficar entre 15 e 180 minutos.');
  if (!validPrice(price)) throw fail(400, 'O preço deve ficar entre R$ 20 e R$ 500.');
  const { rows } = await pool.query(
    `INSERT INTO lesson_offers (teacher_id, title, subject, level, starts_at, duration_min, price, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [req.user.id, title, profileRows[0].subject, level, startsAt, duration, price, String(req.body.description || '').trim().slice(0, 1000)]
  );
  res.status(201).json({ offer: rows[0], message: 'Anúncio publicado. Ele já aparece na busca dos alunos.' });
}));

app.patch('/api/offers/:id', ...requireRole('teacher'), asyncRoute(async (req, res) => {
  const status = req.body.status;
  if (!['open', 'closed'].includes(status)) throw fail(400, 'Status inválido.');
  const { rows } = await pool.query(
    'UPDATE lesson_offers SET status = $2 WHERE id = $1 AND teacher_id = $3 RETURNING id',
    [Number(req.params.id), status, req.user.id]
  );
  if (!rows[0]) throw fail(404, 'Anúncio não encontrado.');
  res.json({ ok: true });
}));

app.delete('/api/offers/:id', ...requireRole('teacher'), asyncRoute(async (req, res) => {
  const { rows } = await pool.query('DELETE FROM lesson_offers WHERE id = $1 AND teacher_id = $2 RETURNING id', [Number(req.params.id), req.user.id]);
  if (!rows[0]) throw fail(404, 'Anúncio não encontrado.');
  res.json({ ok: true });
}));

app.patch('/api/lessons/:id/action', requireAuth, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await pool.query('SELECT * FROM lessons WHERE id = $1', [id]);
  const lesson = rows[0];
  if (!lesson) throw fail(404, 'Aula não encontrada.');
  const action = req.body.action;
  if (action === 'accept' || action === 'decline' || action === 'complete') {
    if (req.user.role !== 'teacher' || String(lesson.teacher_id) !== String(req.user.id)) throw fail(403, 'Apenas o professor desta aula pode fazer isso.');
    if (action === 'accept' || action === 'decline') {
      if (lesson.status !== 'pending') throw fail(409, 'Este pedido já foi respondido.');
      const status = action === 'accept' ? 'accepted' : 'declined';
      const payment = action === 'decline' ? 'refunded_demo' : lesson.payment_status;
      await pool.query('UPDATE lessons SET status = $2, payment_status = $3 WHERE id = $1', [id, status, payment]);
    } else {
      if (lesson.status !== 'accepted') throw fail(409, 'Aceite a aula antes de marcá-la como concluída.');
      await pool.query("UPDATE lessons SET status = 'completed', payment_status = CASE WHEN payment_status = 'held_demo' THEN 'released_demo' ELSE payment_status END WHERE id = $1", [id]);
    }
  } else if (action === 'hold_demo') {
    if (req.user.role !== 'student' || String(lesson.student_id) !== String(req.user.id)) throw fail(403, 'Apenas o aluno desta aula pode simular o pagamento.');
    if (lesson.status !== 'accepted' || lesson.payment_status !== 'pending_demo') throw fail(409, 'A aula precisa estar aceita e aguardando o pagamento demonstrativo.');
    await pool.query("UPDATE lessons SET payment_status = 'held_demo' WHERE id = $1", [id]);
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

app.get('/api/admin/overview', ...requireRole('admin'), asyncRoute(async (req, res) => {
  const [userStats, teacherStats, reportStats, lessonStats, offerStats, lessonsResult] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE role = 'student')::int AS students,
                COUNT(*) FILTER (WHERE role = 'teacher')::int AS teachers,
                COUNT(*) FILTER (WHERE role = 'admin')::int AS admins,
                COUNT(*) FILTER (WHERE created_at >= date_trunc('month', NOW()))::int AS new_this_month
                FROM users`),
    pool.query(`SELECT COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
                COUNT(*) FILTER (WHERE status = 'verified')::int AS verified,
                COUNT(*) FILTER (WHERE status = 'suspended')::int AS suspended
                FROM teacher_profiles`),
    pool.query(`SELECT COUNT(*) FILTER (WHERE status = 'open')::int AS open,
                COUNT(*) FILTER (WHERE status = 'reviewed')::int AS reviewed FROM reports`),
    pool.query(`SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
                COUNT(*) FILTER (WHERE status IN ('pending', 'accepted'))::int AS active,
                COUNT(*) FILTER (WHERE scheduled_at >= date_trunc('month', NOW()))::int AS this_month
                FROM lessons`),
    pool.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'open')::int AS open FROM lesson_offers`),
    pool.query(`SELECT l.id, l.scheduled_at, l.status, l.payment_status, l.subject,
                       t.name AS teacher_name, s.name AS student_name,
                       COALESCE(o.price, p.hourly_rate)::int AS price
                FROM lessons l
                JOIN users t ON t.id = l.teacher_id JOIN users s ON s.id = l.student_id
                JOIN teacher_profiles p ON p.user_id = l.teacher_id
                LEFT JOIN lesson_offers o ON o.id = l.offer_id
                ORDER BY l.scheduled_at DESC LIMIT 5000`)
  ]);
  const lessons = lessonsResult.rows;
  const summary = summarizeRevenue(lessons, platformFeeRate);
  res.json({
    rate: platformFeeRate,
    users: userStats.rows[0],
    teachers: teacherStats.rows[0],
    reports: reportStats.rows[0],
    lessons: { ...lessonStats.rows[0], priced: lessons.length },
    offers: offerStats.rows[0],
    revenue: summary,
    monthly: buildMonthlyRevenue(lessons, platformFeeRate),
    topTeachers: summary.topTeachers,
    recentLessons: lessons.slice(0, 12)
  });
}));

app.get('/api/admin/users', ...requireRole('admin'), asyncRoute(async (req, res) => {
  const values = [];
  const conditions = [];
  if (['student', 'teacher', 'admin'].includes(req.query.role)) {
    values.push(req.query.role);
    conditions.push(`u.role = $${values.length}`);
  }
  if (req.query.q) {
    values.push(`%${String(req.query.q).slice(0, 60)}%`);
    conditions.push(`(u.name ILIKE $${values.length} OR u.email ILIKE $${values.length})`);
  }
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.student_name, u.guardian_email, u.created_at,
            p.status AS teacher_status, p.subject,
            (SELECT COUNT(*)::int FROM lessons WHERE student_id = u.id) AS lessons_as_student,
            (SELECT COUNT(*)::int FROM lessons WHERE teacher_id = u.id) AS lessons_as_teacher
     FROM users u LEFT JOIN teacher_profiles p ON p.user_id = u.id
     ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
     ORDER BY u.created_at DESC LIMIT 200`, values
  );
  res.json({ users: rows });
}));

app.patch('/api/admin/users/:id/role', ...requireRole('admin'), asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const role = req.body.role;
  if (!Number.isSafeInteger(id)) throw fail(400, 'Conta inválida.');
  if (!['student', 'teacher'].includes(role)) throw fail(400, 'Só é possível alternar entre aluno/responsável e professor. Para criar curadoria, use o script create-admin.');
  if (id === req.user.id) throw fail(400, 'Você não pode alterar a sua própria classe.');
  const { rows: target } = await pool.query('SELECT id, role FROM users WHERE id = $1', [id]);
  if (!target[0]) throw fail(404, 'Conta não encontrada.');
  if (target[0].role === 'admin') throw fail(403, 'Contas de curadoria só podem ser alteradas diretamente no banco.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET role = $2 WHERE id = $1', [id, role]);
    if (role === 'teacher') {
      await client.query(
        `INSERT INTO teacher_profiles (user_id, subject, status) VALUES ($1, 'Matemática', 'pending')
         ON CONFLICT (user_id) DO NOTHING`, [id]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
  res.json({ ok: true, message: 'Classe atualizada.' });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Rota da API não encontrada.' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'A imagem deve ter até 2 MB.' : 'Erro no envio da imagem.' });
  if (error.code === '23505') return res.status(409).json({ error: 'Este registro já existe.' });
  console.error(error);
  res.status(error.status || 500).json({ error: error.status ? error.message : 'Ocorreu um erro interno.' });
});

if (require.main === module) {
  ensureReady()
    .then(() => app.listen(port, () => console.log(`Reforça disponível em http://localhost:${port}`)))
    .catch((error) => {
      console.error('Não foi possível iniciar o Reforça. Verifique DATABASE_URL e o schema no Neon.', error.message);
      process.exit(1);
    });
}

module.exports = app;
module.exports.pool = pool;
module.exports.ensureReady = ensureReady;
module.exports.seedDemoData = seedDemoData;
