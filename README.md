# Reforça — MVP conectado ao Neon

MVP web para aproximar alunos/responsáveis e professores de reforço. Mantém o design existente e adiciona API Node.js, contas por perfil e persistência em PostgreSQL/Neon.

## Rodar localmente

1. Instale o Node.js 22 ou superior.
2. Crie uma base PostgreSQL no Neon e copie a connection string com SSL.
3. Na raiz do projeto, copie `.env.example` para `.env` e preencha `DATABASE_URL`. Troque `SESSION_SECRET` por uma sequência aleatória longa (mínimo 32 caracteres). Não compartilhe nem envie o `.env`.
4. No terminal, dentro da pasta do projeto, execute:

   ```sh
   npm install
   npm start
   ```

5. Abra `http://localhost:3000`.
6. Para rodar os testes unitários: `npm test`. Para apagar e recriar os dados da demo: `npm run reset:demo`.

Na inicialização, o servidor aplica `db/schema.sql` (com `CREATE TABLE IF NOT EXISTS` e `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) e popula contas e registros fictícios se ainda não existirem. Isso funciona como migração automática no Neon: basta a aplicação subir conectada ao banco. Se preferir aplicar manualmente no console do Neon, use `db/migrations/002_profile_fields.sql` (campos de perfil) e `db/migrations/003_lesson_offers.sql` (tabela de anúncios). Ambos são idempotentes.

## Contas de demonstração

Todas usam a senha `Reforca123!`.

| Perfil | E-mail |
| --- | --- |
| Aluno/responsável | `aluno@reforca.demo` |
| Professor de matemática | `mariana@reforca.demo` |
| Professor de português | `rafael@reforca.demo` |
| Professor de ciências | `camila@reforca.demo` |
| Professor de inglês | `lucas@reforca.demo` |
| Professor de história | `ana@reforca.demo` |

Não existe conta de curadoria demo. **Qualquer admin é criado diretamente no banco** — nunca pelo cadastro público nem por um botão na interface.

## Acesso à curadoria

Escolha uma das duas formas (a conta é gravada com `role = admin` no Neon):

1. **Pelo `.env`** (ideal para o admin inicial): preencha `ADMIN_EMAIL`, `ADMIN_PASSWORD` (mínimo 8 caracteres) e, opcionalmente, `ADMIN_NAME`. A conta é criada/atualizada na inicialização.
2. **Pelo script**, a qualquer momento:

   ```sh
   npm run create:admin -- --email admin@seu-dominio.com --name "Curadoria" --password "uma-senha-longa"
   ```

   Sem argumentos, o script pergunta interativamente.

Ao entrar, a conta admin **vai direto para o painel da curadoria**: não há busca, cadastro de professor nem atalhos de aluno na interface. A antiga conta `curadoria@reforca.demo` é automaticamente rebaixada e desativada no seed, caso exista em um banco antigo. As rotas `/api/admin/*` exigem `role = admin` na sessão.

## O que dá para demonstrar

- Cadastro e login com contas salvas no banco; cadastro de aluno pede nome do aluno e e-mail do responsável.
- Perfis de professor e área do professor; novos cadastros ficam pendentes até a curadoria aprovar.
- Busca persistida por matéria, série, faixa de preço e disponibilidade, agora com foto, título, cidade e especialidades no card.
- Perfil público do professor: clique em **Ver perfil completo** para ver sobre, experiência, avaliações e vídeo de apresentação.
- Foto de perfil enviada pelo professor (JPG/PNG/WebP até 2 MB), armazenada no Neon e servida por `/api/profile/avatar/:id` — funciona em ambiente serverless como a Vercel.
- Professor aprovado publica anúncios de aula (título, horário, duração, preço e descrição) que aparecem na seção **Aulas anunciadas** da busca, com os mesmos filtros.
- Pedido de aula feito pelo aluno (direto pelo perfil ou a partir de um anúncio) e fluxo do professor para aceitar, recusar e concluir, com checagem de horários conflitantes.
- Sala de videochamada ilustrativa, status de pagamento/repasse simulados, cancelamento de 12 horas, resumo para o responsável e avaliação.
- Denúncia suspende o perfil imediatamente e cria uma pendência visível à curadoria.

## Painel da curadoria

O painel tem cinco abas:

- **Visão geral**: usuários, professores ativos/pendentes, aulas, ganho da plataforma no mês, denúncias abertas, anúncios ativos e um gráfico de 6 meses.
- **Professores**: aprovar ou suspender perfis, com a lista completa e o status de cada um.
- **Denúncias**: motivo, denunciante, data, botão de marcar como revisada e de suspender o professor.
- **Contas**: todos os usuários com e-mail, classe, situação, aulas e data de criação; filtro por classe e troca entre **aluno/responsável** e **professor**. Contas de curadoria não podem ser alteradas por aqui — somente via banco/.env.
- **Financeiro**: bruto, taxa, líquido e previsto (mensal e geral), evolução mensal, últimas aulas e professores com maior faturamento.

A taxa padrão é **15% sobre aulas concluídas** e pode ser alterada com `PLATFORM_FEE_RATE` no `.env` (ex.: `0.10`). O valor de cada aula é o preço do anúncio, quando o pedido veio de um anúncio, ou o preço do perfil do professor. Todos os valores são **simulados**, para demonstração.

## Limites da versão acadêmica

As contas, perfis, avaliações e aulas de demonstração são fictícios. Não use dados pessoais reais, especialmente de menores. O sistema não valida documentos nem antecedentes, não envia e-mails e não cobra ou transfere dinheiro. O link do Jitsi é somente uma demonstração, sem controles próprios para uma aula com menor. A autenticação usa hash de senha e sessão simples por cookie; não usa JWT e não é uma implementação para produção.

Para lançar a plataforma a usuários reais, faltam revisão jurídica de LGPD/ECA, processo real de verificação, controles reforçados para menores, operação segura de videochamada, integração de pagamento, notificações e implantação com configuração apropriada.

## Robustez e deploy (Vercel)

- `npm test` roda os testes unitários das validações com `node:test` (sem dependências extras).
- `npm run reset:demo` apaga aulas, anúncios, avaliações, denúncias e usuários da demo e reaplica o seed. Aceita `--yes` para pular a confirmação: `npm run reset:demo -- --yes`.
- Todas as rotas que alteram dados exigem token CSRF: o front buscar `GET /api/csrf` e envia o token no cabeçalho `X-CSRF-Token`; o cookie é `HttpOnly`, `SameSite=Lax` e `Secure` em produção.
- Login e cadastro têm rate limit em memória (20 requisições por IP a cada 15 minutos). Em serverless o limite é por instância; para limite global, use um serviço externo.
- O schema e o seed são aplicados sob demanda na primeira requisição (`ensureReady()`), o que evita depender de `app.listen` no Vercel. O mesmo arquivo `server.js` é exportado como app Express.
- `api/index.js` e `vercel.json` são o entry point serverless; `public/**` é servido como arquivo estático. Configure `DATABASE_URL`, `SESSION_SECRET` (32+ caracteres) e, se quiser, `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NAME` como variáveis de ambiente da Vercel.
- Em produção use HTTPS (a Vercel já fornece), `NODE_ENV=production` e um banco Neon com connection pooling. As sessões ficam na tabela `sessions` via `connect-pg-simple`.
