# Reforça — plataforma de reforço escolar (MVP)

**Entrega acadêmica — 30/11/2026**<br>
**Grupo:** [Nome do grupo]<br>
**Integrantes:** [Nomes dos integrantes]

O Reforça é um MVP web que aproxima alunos/responsáveis de professores de reforço escolar. O projeto cobre o fluxo completo — descoberta do professor, pedido de aula, acompanhamento, aula demonstrativa, avaliação e moderação — sobre uma API Node.js e um banco PostgreSQL no Neon.

> **Escopo:** demonstração acadêmica com dados fictícios. O sistema não processa pagamentos reais, não envia e-mails e não deve ser usado com menores sem revisão jurídica e operacional.

## Sumário

1. [Sobre o projeto](#sobre-o-projeto)
2. [Funcionalidades](#funcionalidades)
3. [Stack e arquitetura](#stack-e-arquitetura)
4. [Estrutura do repositório](#estrutura-do-repositório)
5. [Pré-requisitos](#pré-requisitos)
6. [Como rodar localmente](#como-rodar-localmente)
7. [Variáveis de ambiente](#variáveis-de-ambiente)
8. [Banco de dados](#banco-de-dados)
9. [Contas de demonstração](#contas-de-demonstração)
10. [Painel da curadoria](#painel-da-curadoria)
11. [Regras de negócio](#regras-de-negócio)
12. [Segurança e privacidade](#segurança-e-privacidade)
13. [Testes](#testes)
14. [Deploy na Vercel](#deploy-na-vercel)
15. [Documentação e entrega](#documentação-e-entrega)
16. [Limitações e cuidados](#limitações-e-cuidados)
17. [Problemas comuns](#problemas-comuns)
18. [Checklist de entrega](#checklist-de-entrega)

## Sobre o projeto

Encontrar um professor de reforço confiável, comparar preço e horário e acompanhar as aulas costuma acontecer em conversas dispersas. O Reforça organiza esse processo em uma única aplicação, com três perfis:

- **Aluno/responsável:** busca professores, compara perfis e anúncios, pede aulas, acompanha o status e avalia aulas concluídas.
- **Professor:** mantém o perfil público, publica anúncios de aula, responde pedidos e registra o resumo de cada aula.
- **Curadoria (admin):** aprova ou suspende professores, trata denúncias, acompanha contas, aulas e faturamento simulado.

O que o MVP demonstra na prática:

- autenticação e autorização por perfil, com sessão persistida no banco;
- busca com filtros combinados e perfil público do professor;
- pedido de aula com validação de antecedência e conflito de horário;
- fluxo de aceite, pagamento simulado, conclusão, resumo e avaliação;
- moderação de perfis e denúncias com efeito imediato;
- painel administrativo com indicadores e cinco abas;
- layout responsivo de 320 px a monitores widescreen;
- testes automatizados das validações e do cálculo de receita.

Este repositório é a implementação do produto. Os cinco planos anteriores (viabilidade, escopo, tempo, custos e qualidade) estão nos arquivos `Trabalho_Laboratorio_Empreendimentos_Reforca_Completo.docx` e `.pdf`, que **não foram alterados**. O documento técnico e a apresentação da entrega atual ficam em `documentacao/`.

## Funcionalidades

| Área | O que está implementado |
| --- | --- |
| **Público** | Busca por matéria, série, faixa de preço, disponibilidade e texto livre. Cards com foto, título, cidade, experiência, especialidades e nota. Perfil completo com apresentação, vídeo, avaliações e preço. Seção de **Aulas anunciadas** com os mesmos filtros. |
| **Aluno/responsável** | Cadastro com nome do aluno e e-mail do responsável; login e logout; pedido de aula direto pelo perfil ou por um anúncio; pagamento demonstrativo; cancelamento com regra de 12 horas; acompanhamento dos status; avaliação de aula concluída. |
| **Professor** | Cadastro que fica **pendente** até a aprovação da curadoria; edição de bio, apresentação, cidade, experiência, especialidades, vídeo, preço, série e disponibilidade; upload e remoção de foto; criação, edição e encerramento de anúncios; aceite, recusa e conclusão de aulas; resumo do que foi trabalhado. |
| **Curadoria** | Visão geral com indicadores e gráfico de 6 meses; aprovação e suspensão de professores; denúncias; gestão de contas; financeiro com bruto, taxa, líquido e previsto. |
| **Transversal** | Validação de entrada no servidor, proteção CSRF, rate limit no login/cadastro, mensagens de erro em português, layout responsivo e dados de demonstração recriáveis. |

### Fluxo principal para demonstrar

1. Abrir a home e usar a busca (matéria, série, preço ou disponibilidade).
2. Abrir o perfil de um professor ou um anúncio de aula.
3. Entrar como aluno e pedir a aula.
4. Entrar como professor, aceitar o pedido e, se quiser, simular o pagamento pelo lado do aluno.
5. Concluir a aula, registrar o resumo e avaliar.
6. Entrar como curadoria e conferir o reflexo nos indicadores, nas contas e no financeiro.

## Stack e arquitetura

| Camada | Tecnologia |
| --- | --- |
| Front-end | HTML5, CSS3 e JavaScript puro (sem framework), em `public/` |
| Back-end | Node.js 22+ e Express 5, em `server.js` |
| Banco | PostgreSQL no Neon, acessado com `pg` |
| Sessão | `express-session` + `connect-pg-simple` (tabela `user_sessions`) |
| Senhas | `bcryptjs` (custo 10) |
| Upload | `multer` em memória, com limite de 2 MB e validação de assinatura do arquivo |
| Testes | `node:test` (sem dependências extras) |
| Deploy | Vercel serverless (`api/index.js` + `vercel.json`) |

Fluxo de uma requisição:

```text
Navegador (public/index.html + public/app.js)
        │  fetch JSON + cookie de sessão + X-CSRF-Token
        ▼
Express 5 (server.js)
        │  validação, autorização por perfil, regras de negócio
        ├── multer / bcryptjs
        ▼
PostgreSQL (Neon)
        └── users, teacher_profiles, lessons, reviews,
            reports, lesson_offers, user_sessions
```

O mesmo `server.js` é exportado como app Express. Localmente ele sobe com `app.listen`; na Vercel, `api/index.js` exporta esse app e o schema/seed são aplicados sob demanda na primeira requisição (`ensureReady()`).

## Estrutura do repositório

```text
trabalho-robson/
├─ api/
│  └─ index.js              # entry point serverless da Vercel
├─ db/
│  ├─ schema.sql            # tabelas, índices e migrações idempotentes
│  └─ migrations/
│     ├─ 002_profile_fields.sql
│     └─ 003_lesson_offers.sql
├─ lib/
│  ├─ revenue.js            # cálculo de bruto, taxa, líquido e previsto
│  └─ validation.js         # e-mail, preço, duração, tags, URL e imagem
├─ public/
│  ├─ index.html            # estrutura e CSS da aplicação
│  └─ app.js                # telas, chamadas de API e regras de interface
├─ scripts/
│  ├─ create-admin.js       # cria ou atualiza uma conta de curadoria
│  └─ reset-demo.js         # apaga e recria os dados de demonstração
├─ test/
│  ├─ revenue.test.js
│  └─ validation.test.js
├─ documentacao/            # documento técnico, apresentação e prints
├─ index.html               # aviso para quem abre a pasta sem o servidor
├─ server.js                # API, sessão, autenticação e regras
├─ vercel.json              # rotas do deploy serverless
├─ package.json
├─ .env.example
└─ README.md
```

Pastas e arquivos que **não** devem ser entregues/versionados: `node_modules/`, `.env`, `.env.*` (exceto `.env.example`), `npm-debug.log*` e `backup-neon-*.dump`.

## Pré-requisitos

- **Node.js 22 ou superior** (definido em `package.json` → `engines`).
- **npm** (acompanha o Node).
- Uma base **PostgreSQL** acessível por connection string. O caminho recomendado é o **Neon**, que já fornece SSL e pooling.
- Navegador moderno (Chrome, Edge, Firefox ou Safari).
- Conta na **Vercel** apenas se for fazer o deploy.

## Como rodar localmente

1. Instale as dependências:

   ```sh
   npm install
   ```

2. Crie um projeto no [Neon](https://neon.tech) e copie a connection string com SSL. Ela se parece com:

   ```text
   postgresql://usuario:senha@host.neon.tech/neondb?sslmode=require
   ```

3. Crie o `.env` a partir do exemplo.

   **PowerShell:**

   ```powershell
   Copy-Item .env.example .env
   ```

   **Bash/Git Bash:**

   ```sh
   cp .env.example .env
   ```

4. Edite o `.env` e preencha pelo menos:

   - `DATABASE_URL` com a connection string do Neon;
   - `SESSION_SECRET` com uma sequência aleatória de **32 caracteres ou mais**.

   Para gerar uma chave:

   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

5. Suba o servidor:

   ```sh
   npm start
   ```

   Durante o desenvolvimento, `npm run dev` reinicia o processo a cada alteração.

6. Abra **http://localhost:3000**.

   Não abra `public/index.html` nem o `index.html` da raiz diretamente pelo sistema de arquivos: a aplicação depende da API, da sessão e do banco.

7. Na primeira execução, o servidor aplica `db/schema.sql` e cria as contas/registros de demonstração antes de começar a ouvir. Se o Neon estiver hibernando, a primeira conexão pode levar alguns segundos. O terminal confirma:

   ```text
   Reforça disponível em http://localhost:3000
   ```

8. Para validar a instalação:

   ```sh
   npm test
   ```

Se o servidor encerrar com mensagem sobre `DATABASE_URL` ou `SESSION_SECRET`, o `.env` não foi encontrado ou está incompleto. Veja [Problemas comuns](#problemas-comuns).

## Variáveis de ambiente

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `DATABASE_URL` | Sim | — | Connection string do PostgreSQL/Neon, com SSL. |
| `SESSION_SECRET` | Sim | — | Chave que assina o cookie de sessão. Mínimo de 32 caracteres. |
| `PORT` | Não | `3000` | Porta do servidor local. |
| `ADMIN_EMAIL` | Não | — | E-mail da conta de curadoria criada/atualizada no seed. |
| `ADMIN_PASSWORD` | Não | — | Senha da conta acima. Mínimo de 8 caracteres. Obrigatória se `ADMIN_EMAIL` for usada. |
| `ADMIN_NAME` | Não | `Curadoria Reforça` | Nome exibido da conta de curadoria. |
| `PLATFORM_FEE_RATE` | Não | `0.15` | Taxa da plataforma sobre aulas concluídas. Aceita valores de `0` até menos de `1`. |
| `NODE_ENV` | Não | `development` | Com `production`, ativa cookie `Secure` e `trust proxy`. |

O `.env` é ignorado pelo Git. Nunca publique esse arquivo, a connection string ou a senha da curadoria.

## Banco de dados

O schema é aplicado automaticamente:

- **Local (`npm start`):** antes de o servidor começar a ouvir.
- **Serverless (Vercel):** na primeira requisição à API, por meio de `ensureReady()`.

Tabelas principais:

| Tabela | Conteúdo |
| --- | --- |
| `users` | Contas dos três perfis, dados do aluno/responsável, hash de senha e foto (bytes). |
| `teacher_profiles` | Matéria, bio, apresentação, cidade, experiência, tags, preço, disponibilidade, vídeo e status (`pending`, `verified`, `suspended`). |
| `lessons` | Pedidos e aulas: aluno, professor, horário, status, pagamento simulado, link e resumo. |
| `reviews` | Avaliação de 1 a 5 e comentário, uma por aula concluída. |
| `reports` | Denúncias de alunos contra professores, com motivo e status. |
| `lesson_offers` | Anúncios de aula criados por professores aprovados. |
| `user_sessions` | Sessões persistidas pelo `connect-pg-simple`. |

As migrações `db/migrations/002_profile_fields.sql` e `003_lesson_offers.sql` são idempotentes e servem para aplicar os campos novos manualmente no console do Neon, se necessário. O `schema.sql` também contém os `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` correspondentes.

### Recriar os dados de demonstração

```sh
npm run reset:demo
```

Para pular a confirmação:

```sh
npm run reset:demo -- --yes
```

O comando **apaga** aulas, anúncios, avaliações, denúncias, perfis, sessões e usuários e reaplica o seed. Contas de curadoria criadas manualmente com `create:admin` também são removidas; a conta definida por `ADMIN_EMAIL`/`ADMIN_PASSWORD` é recriada. Use apenas em ambiente de demonstração.

## Contas de demonstração

Em uma base recém-criada (ou após `npm run reset:demo`), todas usam a senha:

```text
Reforca123!
```

| Perfil | E-mail |
| --- | --- |
| Aluno/responsável | `aluno@reforca.demo` |
| Professora de Matemática | `mariana@reforca.demo` |
| Professor de Português | `rafael@reforca.demo` |
| Professora de Ciências | `camila@reforca.demo` |
| Professor de Inglês | `lucas@reforca.demo` |
| Professora de História | `ana@reforca.demo` |

Não existe conta de curadoria pública. **Contas admin são criadas apenas pelo `.env` ou pelo script**, nunca pelo cadastro público. Se um banco antigo tiver `curadoria@reforca.demo` como admin, o seed rebaixa essa conta para aluno e substitui a senha.

## Painel da curadoria

Há duas formas de criar a conta admin:

**1. Pelo `.env`** (útil para o admin inicial):

```env
ADMIN_EMAIL=admin@seu-dominio.com
ADMIN_PASSWORD=uma-senha-longa
ADMIN_NAME=Curadoria
```

A conta é criada ou atualizada na próxima execução do seed (reinicie o servidor depois de editar o `.env`).

**2. Pelo script**, a qualquer momento:

```sh
npm run create:admin -- --email admin@seu-dominio.com --name "Curadoria" --password "uma-senha-longa"
```

Sem argumentos, o script pergunta nome, e-mail e senha interativamente. A senha precisa ter pelo menos 8 caracteres.

Ao entrar, a conta admin vai direto para o painel, sem a busca pública. As rotas `/api/admin/*` exigem `role = admin` na sessão. O painel tem cinco abas:

- **Visão geral:** total de usuários, professores ativos/pendentes, aulas, ganho da plataforma no mês, denúncias abertas, anúncios ativos e gráfico dos últimos 6 meses.
- **Professores:** lista completa com status e ações de aprovar ou suspender.
- **Denúncias:** motivo, denunciante, data, marcar como revisada e suspender o professor.
- **Contas:** e-mail, classe, situação, aulas como aluno/professor e data de criação; filtro por classe e troca entre aluno/responsável e professor.
- **Financeiro:** bruto, taxa, líquido e previsto (mensal e geral), evolução mensal, últimas aulas e professores com maior faturamento.

Contas de curadoria não podem ser alteradas pela aba **Contas**; para criar, promover ou remover um admin, use o script, o `.env` ou o console do Neon. Se criar uma conta temporária para a apresentação, remova-a depois (o `reset:demo` também a remove).

## Regras de negócio

### Catálogo e perfis

- Matérias aceitas: **Matemática, Português, Ciências, Inglês e História**.
- Séries: **Fundamental II** e **Ensino médio**.
- Preço da aula: **R$ 20 a R$ 500**.
- Duração de anúncio: **15 a 180 minutos**.
- Experiência: **0 a 60 anos**.
- Tags: até **8** itens, sem duplicatas.
- Limites de texto: bio 500, apresentação 2.000, título 120, cidade 80, pedido 1.000, resumo 1.000, comentário 500 e motivo de denúncia 500 caracteres.
- Professor recém-cadastrado entra como `pending` e só aparece na busca depois de aprovado (`verified`).

### Aulas e pagamentos

- O pedido precisa ser para pelo menos **1 hora à frente**.
- O sistema recusa um pedido se o professor já tiver aula `pending` ou `accepted` em um intervalo de **30 minutos** do horário escolhido.
- Status da aula: `pending`, `accepted`, `declined`, `cancelled_free`, `cancelled_late` e `completed`.
- Status de pagamento (simulado): `pending_demo`, `held_demo`, `released_demo`, `refunded_demo` e `late_fee_demo`.
- Cancelamento pelo aluno com **12 horas ou mais** de antecedência é gratuito; abaixo disso, gera taxa simulada.
- O professor aceita ou recusa; depois aceita, pode concluir. O resumo só pode ser gravado em aula concluída.
- A avaliação só existe para aula concluída do próprio aluno, uma por aula, com nota de 1 a 5.
- A taxa da plataforma é **15% sobre aulas concluídas** e pode ser alterada por `PLATFORM_FEE_RATE`.
- O valor da aula é o preço do anúncio, quando o pedido veio de um anúncio, ou o preço do perfil do professor.
- Todos os valores e links de videochamada (Jitsi) são **demonstrativos**.

### Moderação e upload

- Uma denúncia de aluno suspende o perfil imediatamente e cancela as aulas futuras ainda pendentes/aceitas daquele professor.
- A curadoria pode aprovar ou suspender qualquer professor.
- Foto de perfil: **JPG, PNG ou WebP**, até **2 MB**, com conferência da assinatura real do arquivo (não apenas da extensão/MIME). Apenas professor e admin podem enviar/remover.
- A foto fica armazenada no banco (`BYTEA`) e é servida por `GET /api/profile/avatar/:id`, com cache de 1 hora.

## Segurança e privacidade

- Senhas com **bcrypt** (custo 10); a senha em texto puro nunca é armazenada.
- Sessão em cookie `HttpOnly`, `SameSite=Lax` e `Secure` quando `NODE_ENV=production`; validade de 7 dias.
- **CSRF:** o front busca `GET /api/csrf` e envia o token no cabeçalho `X-CSRF-Token`. Requisições de escrita sem token são recusadas.
- **Rate limit** em memória para login e cadastro: 20 requisições por IP a cada 15 minutos.
- Consultas SQL parametrizadas; corpo JSON/urlencoded limitado a 30 KB.
- Upload limitado a 2 MB e uma imagem por requisição, com validação de bytes.
- Autorização por perfil no servidor (`requireRole`), não apenas na interface.
- `.env` e backups ficam fora do Git; nenhum segredo real deve ser versionado.
- Os dados de demonstração são fictícios. Não use dados pessoais reais, especialmente de menores.

## Testes

```sh
npm test
```

A suíte usa `node:test` e cobre:

- normalização e validação de e-mail;
- preço entre R$ 20 e R$ 500;
- duração entre 15 e 180 minutos;
- tags sem duplicatas, com limite de 8;
- bloqueio de URL que não seja HTTPS;
- identificação de assinaturas reais de JPG/PNG/WebP;
- arredondamento de dinheiro em centavos;
- cálculo de bruto, taxa, líquido e previsto;
- agregação mensal dos últimos 6 meses.

Resultado esperado: **11 testes, 11 aprovados, 0 falhas**.

A validação de responsividade foi feita separadamente, com o sistema no ar, medindo a largura real da página de 320 px a 1920 px nos três perfis e nas cinco abas do painel. Esse teste não faz parte do `npm test` porque depende de navegador.

## Deploy na Vercel

O projeto está preparado para deploy serverless:

- `api/index.js` exporta o app Express;
- `vercel.json` encaminha `/` e `/index.html` para `public/index.html`, `/app.js` para `public/app.js` e o restante para a API;
- `public/**` é servido como arquivo estático.

Passos:

1. Importe o repositório na Vercel.
2. Configure as variáveis de ambiente:
   - `DATABASE_URL` (Neon com pooling);
   - `SESSION_SECRET` (32+ caracteres);
   - `NODE_ENV=production`;
   - opcionalmente `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` e `PLATFORM_FEE_RATE`.
3. Faça o deploy. O schema e o seed são aplicados na primeira requisição.
4. Abra a URL gerada e faça um login de teste.

Cuidados em produção:

- use HTTPS (a Vercel fornece);
- mantenha o banco Neon com pooling;
- o rate limit é por instância em serverless; para limite global, use um serviço externo;
- a primeira requisição após hibernação do Neon pode demorar alguns segundos;
- o armazenamento da foto no banco funciona bem para demonstração, mas um storage de objetos é mais adequado em escala.

## Documentação e entrega

| Arquivo | Conteúdo |
| --- | --- |
| `documentacao/Documento_Tecnico_Reforca.docx` | Documento técnico do produto com 12 capítulos, 14 figuras e 46 tabelas: problema, solução, telas, fluxo, arquitetura, banco, API, regras, segurança, testes, roteiro de demonstração, análise crítica e roadmap. |
| `documentacao/Documento_Tecnico_Reforca.pdf` | Versão em PDF do documento, para leitura e entrega. |
| `documentacao/Apresentacao_Reforca.pptx` | Apresentação 16:9 com 19 slides e notas do apresentador, incluindo prints reais do sistema. |
| `documentacao/prints/` | 19 imagens: telas do sistema e diagramas usados no documento e nos slides. |
| `documentacao/LEIA-ME.txt` | Guia de entrega, contas de demonstração, roteiro de apresentação e limites que devem ser declarados. |
| `Trabalho_Laboratorio_Empreendimentos_Reforca_Completo.docx` / `.pdf` | Entrega anterior com os cinco planos. Não foi alterada. |

Antes de entregar, substitua os placeholders **no README, no DOCX e no PPTX**:

```text
[Nome do grupo]
[Nomes dos integrantes]
```

A data de entrega usada nos materiais é **30/11/2026**; ajuste se o calendário mudar.

## Limitações e cuidados

- Contas, perfis, avaliações, aulas e anúncios são fictícios.
- Não há verificação de documentos, antecedentes ou identidade do professor.
- Não há envio de e-mail, confirmação de conta nem recuperação de senha.
- Pagamento, repasse, estorno e taxa são **simulações**; não existe gateway.
- A videochamada é um link externo do Jitsi, sem moderação ou controles para menores.
- A autenticação é adequada para o exercício, mas não substitui uma implementação de produção.
- O rate limit é em memória e a checagem de conflito de agenda não é uma constraint do banco.
- Para uso real, faltam revisão de LGPD/ECA, consentimento de responsáveis, verificação documental, moderação de videochamada, integração de pagamento, notificações e operação com suporte.

## Problemas comuns

| Sintoma | Causa provável | O que fazer |
| --- | --- | --- |
| `DATABASE_URL ausente` ao iniciar | `.env` não existe ou está em outra pasta | Crie `.env` na raiz a partir de `.env.example`. |
| `Configure SESSION_SECRET com pelo menos 32 caracteres` | Chave curta ou ausente | Gere uma chave com o comando da seção [Como rodar localmente](#como-rodar-localmente). |
| Erro de conexão/timeout com o Neon | Banco hibernando, URL errada ou SSL ausente | Confira a connection string, mantenha `sslmode=require` e tente novamente. |
| `relation ... does not exist` | Schema não aplicado ou usuário sem permissão | Rode `npm start` novamente; se persistir, aplique `db/schema.sql` no console do Neon. |
| `EADDRINUSE` / porta ocupada | Outra instância na porta 3000 | Altere `PORT` no `.env` e reinicie. |
| `Muitas tentativas` (HTTP 429) | Rate limit de login/cadastro | Aguarde 15 minutos ou reinicie o servidor local. |
| `CSRF inválido` | Página antiga, cookie bloqueado ou acesso por origem diferente | Recarregue com Ctrl+F5, permita cookies e use `http://localhost:3000`. |
| Login funciona, mas o painel admin não aparece | Conta não tem `role = admin` | Crie/promova a conta com `npm run create:admin` e entre novamente. |
| Foto antiga continua aparecendo | Cache da imagem (1 hora) | Recarregue com Ctrl+F5 ou aguarde o cache expirar. |
| Layout antigo após alterações | Cache de `app.js`/`index.html` | Recarregue com Ctrl+F5. |
| `Cannot find module` | Dependências não instaladas | Rode `npm install`. |

## Checklist de entrega

- [ ] `.env` preenchido e **fora** do pacote de entrega.
- [ ] `npm install` e `npm start` funcionando em uma máquina limpa.
- [ ] Login testado com as seis contas de demonstração.
- [ ] Conta de curadoria criada para a apresentação (e removida depois, se temporária).
- [ ] `npm test` com 11/11.
- [ ] Home, aluno, professor e as cinco abas do admin conferidos no celular e no desktop.
- [ ] Placeholders `[Nome do grupo]` e `[Nomes dos integrantes]` substituídos no README, no DOCX e no PPTX.
- [ ] Documento, PDF, apresentação e prints conferidos em `documentacao/`.
- [ ] Nenhum dado pessoal real, senha, token ou connection string nos arquivos entregues.
- [ ] Roteiro de demonstração ensaiado (sugestão: 10 a 12 minutos).

## Autores e uso

**Grupo:** [Nome do grupo]<br>
**Integrantes:** [Nomes dos integrantes]

Projeto desenvolvido para fins acadêmicos. O código e os dados de demonstração não constituem uma oferta comercial nem um serviço pronto para produção.
