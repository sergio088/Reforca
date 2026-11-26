# Reforça — MVP conectado ao Neon

MVP web para aproximar alunos/responsáveis e professores de reforço. Mantém o design existente e adiciona API Node.js, contas por perfil e persistência em PostgreSQL/Neon.

## Rodar localmente

1. Instale o Node.js 22 ou superior.
2. Crie uma base PostgreSQL no Neon e copie a connection string com SSL.
3. Na raiz do projeto, copie `.env.example` para `.env` e preencha `DATABASE_URL`. Troque `SESSION_SECRET` por uma sequência aleatória longa. Não compartilhe nem envie o `.env`.
4. No terminal, dentro da pasta do projeto, execute:

   ```sh
   npm install
   npm start
   ```

5. Abra `http://localhost:3000`.

Na inicialização, o servidor cria as tabelas definidas em `db/schema.sql` e popula contas e registros fictícios se ainda não existirem.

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
| Curadoria | `curadoria@reforca.demo` |

## O que dá para demonstrar

- Cadastro e login com contas salvas no banco; cadastro de aluno pede nome do aluno e e-mail do responsável.
- Perfis de professor e área do professor; novos cadastros ficam pendentes até a curadoria aprovar.
- Busca persistida por matéria, série, faixa de preço e disponibilidade.
- Pedido de aula feito pelo aluno e fluxo do professor para aceitar, recusar e concluir.
- Sala de videochamada ilustrativa, status de pagamento/repasse simulados, cancelamento de 12 horas, resumo para o responsável e avaliação.
- Denúncia suspende o perfil imediatamente e cria uma pendência visível à curadoria.

## Limites da versão acadêmica

As contas, perfis, avaliações e aulas de demonstração são fictícios. Não use dados pessoais reais, especialmente de menores. O sistema não valida documentos nem antecedentes, não envia e-mails e não cobra ou transfere dinheiro. O link do Jitsi é somente uma demonstração, sem controles próprios para uma aula com menor. A autenticação usa hash de senha e sessão simples por cookie; não usa JWT e não é uma implementação para produção.

Para lançar a plataforma a usuários reais, faltam revisão jurídica de LGPD/ECA, processo real de verificação, controles reforçados para menores, operação segura de videochamada, integração de pagamento, notificações e implantação com configuração apropriada.
