// Apaga os dados da demonstração no Neon e reaplica o seed.
// Uso: npm run reset:demo  (confirmação interativa) ou npm run reset:demo -- --yes
require('dotenv').config();

const readline = require('node:readline/promises');
const { stdin: input, stdout: output } = require('node:process');
const { Pool } = require('pg');
const { ensureReady, pool: appPool } = require('../server.js');

async function main() {
  const pool = appPool || new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada.');

  const args = process.argv.slice(2);
  if (!args.includes('--yes')) {
    const rl = readline.createInterface({ input, output });
    const answer = await rl.question('Isso apaga aulas, anúncios, avaliações e usuários da demo. Continuar? [s/N] ');
    rl.close();
    if (!/^s(?:im)?$/i.test(answer.trim())) {
      console.log('Nada foi alterado.');
      return;
    }
  }

  // TRUNCATE limpa tudo que é criado pelo seed, mantendo a estrutura do banco.
  await pool.query(`
    TRUNCATE TABLE
      reviews, reports, lessons, lesson_offers, teacher_profiles, user_sessions, users
    RESTART IDENTITY CASCADE
  `);
  await ensureReady();
  console.log('Demo restaurada: contas, perfis, aulas e anúncios fictícios recriados.');
}

main()
  .catch((error) => {
    console.error('Falha ao restaurar a demo:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await appPool?.end().catch(() => {});
    if (!appPool) await pool?.end().catch(() => {});
  });
