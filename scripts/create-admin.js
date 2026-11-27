// Cria (ou atualiza) uma conta de curadoria diretamente no Neon.
// Uso interativo: npm run create:admin
// Uso por argumentos: npm run create:admin -- --email admin@exemplo.com --name "Curadoria" --password "senha-longa"
require('dotenv').config();

const readline = require('node:readline/promises');
const { stdin: input, stdout: output } = require('node:process');
const bcrypt = require('bcryptjs');
const { normalizeEmail, isEmail } = require('../lib/validation');
const { ensureReady, pool } = require('../server.js');

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : null;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada.');

  let name = arg('name');
  let email = arg('email');
  let password = arg('password');
  if (!name || !email || !password) {
    const rl = readline.createInterface({ input, output });
    name = name || await rl.question('Nome da curadoria: ');
    email = email || await rl.question('E-mail: ');
    password = password || await rl.question('Senha (mínimo 8 caracteres): ');
    rl.close();
  }

  name = String(name || '').trim();
  email = normalizeEmail(email);
  password = String(password || '');
  if (!name || !isEmail(email)) throw new Error('Informe nome e e-mail válidos.');
  if (password.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');

  await ensureReady();
  const passwordHash = await bcrypt.hash(password, 10);
  const { rows } = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = 'admin'
     RETURNING id, name, email, role`,
    [name, email, passwordHash]
  );
  console.log(`Conta de curadoria pronta: ${rows[0].email} (id ${rows[0].id}).`);
  console.log('Não compartilhe a senha. Ela também pode ser definida por ADMIN_EMAIL/ADMIN_PASSWORD no .env.');
}

main()
  .catch((error) => {
    console.error('Falha ao criar conta de curadoria:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end().catch(() => {}));
