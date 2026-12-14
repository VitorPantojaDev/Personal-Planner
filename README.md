# Personal Planner

Agenda pessoal + rotina de estudos + contatos + anotações + listas + diários (dieta e treino), para uso diário no celular e no PC. Instalável como PWA. Sem backend próprio: o frontend (HTML/CSS/JS puro) fala direto com o [Supabase](https://supabase.com) (banco de dados + autenticação + API), hospedado como site estático na [Vercel](https://vercel.com).

## Funcionalidades

- **Agenda**: visões de dia, semana e mês. Compromissos podem repetir (diária ou semanalmente, em dias específicos) e ser vinculados a um contato. Busca por título. Exportação da visão atual em `.txt` e integração opcional com Google Agenda ao salvar. Ao passar o mouse sobre um dia nas visões semana/mês, um tooltip mostra todos os compromissos daquele dia.
- **Tarefas da Semana**: checklist recorrente, sem data fixa — toda segunda-feira, tarefas não revisadas disparam um aviso para renovar ou excluir.
- **Anotações**: notas de texto livre, com busca por título/conteúdo.
- **Estudos**: cursos/disciplinas com carga horária, data limite e cálculo automático de horas/dia necessárias para cumprir a meta. Registro de sessões de estudo, cronômetro embutido. Busca por nome.
- **Contatos**: nome, telefone, endereço, categoria, observações, com pets vinculados. Busca por contato ou pet.
- **Listas**: quadros com duas colunas (ex.: "a fazer" / "feito"), para checklists soltos que não são tarefas da semana nem compromissos.
- **Diários**: agendas específicas, criadas dentro da própria página (como nas Listas), para acompanhar dieta ou treino dia a dia.
  - Cada diário tem um tipo, escolhido na criação e que não muda depois: **dieta**, **treino** ou **livre**.
  - Navegação por dia (anterior, próximo, hoje). Cada registro tem **hora aproximada** (obrigatória, inteiro de 00 a 23), título, categoria e observação opcionais.
  - **Dieta**: calorias, proteínas, carboidratos e gorduras opcionais em cada registro, com o total do dia somado no topo (avisa quantos registros ficaram sem calorias).
  - **Treino**: cada registro de treino pode ter uma tabela de exercícios (exercício, carga em kg, séries e repetições, todos opcionais menos o nome). Os nomes já usados viram sugestões ao digitar.
  - **Baixar o dia (.txt)**: exporta os registros do dia mostrado, com o total em diários de dieta ou os exercícios em diários de treino.
  - Excluir um diário apaga também os registros e exercícios dele.
- **Mural**: recados compartilhados, visíveis a todos os usuários autenticados — pensado para uso entre poucas pessoas (ex.: família).
- **Backup**: baixa um `.json` com os dados do usuário logado, direto do navegador. Cobre as 13 tabelas do app e lê em páginas de 1.000 linhas, para não perder dados em tabelas grandes.
- **PWA**: pode ser instalado na tela inicial do celular (Android via prompt automático, iOS via instrução em tela).

## Arquitetura

```
Navegador (celular / PC)
        │
        │  supabase-js (autenticado)
        ▼
   Supabase (Postgres + Auth + API automática)
```

Não existe servidor backend próprio — o Supabase substitui essa camada. Isso significa:

- **Hospedagem**: qualquer serviço de arquivos estáticos serve (Vercel, Netlify, GitHub Pages). Sem build, sem servidor rodando.
- **Segurança**: a chave pública do Supabase (`anon key`) fica exposta no código do frontend — isso é esperado e seguro nesse modelo. Quem protege os dados são as políticas de **Row Level Security (RLS)** no banco: cada linha só é visível/editável pelo `user_id` dono dela. A chave pública sozinha não dá acesso a nada. Exceção: a tabela `recados` (Mural) é compartilhada entre todos os usuários por design.
- Todo conteúdo digitado pelo usuário (títulos, descrições, observações etc.) passa por uma função `escapeHtml()` antes de ser inserido na página, evitando que HTML/scripts colados nesses campos sejam executados.

## Tabelas do banco

| Módulo | Tabelas |
|---|---|
| Agenda e tarefas da semana | `compromissos`, `tarefas_semana` |
| Contatos | `contatos`, `pets` |
| Estudos | `cursos`, `sessoes_estudo` |
| Anotações | `anotacoes` |
| Listas | `listas`, `lista_itens` |
| Diários | `diarios`, `diario_registros`, `diario_exercicios` |
| Mural | `recados` |

Os registros de um diário ficam em `diario_registros` (ligados a `diarios`) e os exercícios de um treino em `diario_exercicios` (ligados a `diario_registros`). As duas ligações usam exclusão em cascata.

## Estrutura de arquivos

```
index.html                   → tela de login (+ prompt de instalação PWA)
home.html                    → agenda (dia/semana/mês) + tarefas da semana
anotacoes.html               → notas de texto livre
contatos.html                → contatos e pets
diarios.html                 → diários de dieta, treino e livres
estudos.html                 → cursos e sessões de estudo
listas.html                  → quadros de duas colunas
mural.html                   → recados compartilhados
manifest.json                → configuração do PWA
icon-192.png, icon-512.png   → ícones do PWA
style.css                    → estilos de todas as páginas
js/
  supabaseClient.js          → inicializa a conexão com o Supabase (URL + chave) + escapeHtml() + baixarArquivo()
  login.js                   → autenticação + instalação do PWA
  home.js                    → lógica da agenda, das tarefas da semana e do backup
  anotacoes.js               → lógica das anotações
  contatos.js                → lógica de contatos/pets
  diarios.js                 → lógica dos diários, registros, exercícios e download do dia
  estudos.js                 → lógica de cursos/sessões/cronômetro
  listas.js                  → lógica dos quadros de duas colunas
  mural.js                   → lógica dos recados compartilhados
supabase/
  schema.sql                 → schema completo do banco (13 tabelas + RLS)
```

## Como replicar o projeto do zero

### 1. Criar o projeto no Supabase

1. Crie uma conta em [supabase.com](https://supabase.com) (dá pra entrar com GitHub).
2. **New Project** → escolha um nome, gere uma senha de banco (guarde num gerenciador de senhas) e a região mais próxima (`South America (São Paulo)`, se disponível).
3. Nas opções de segurança da criação do projeto, mantenha:
   - **Enable Data API**: marcado (obrigatório).
   - **Automatically expose new tables**: desmarcado.
   - **Enable automatic RLS**: marcado.

### 2. Criar o schema do banco

1. No painel do projeto, abra **SQL Editor** → **New query**.
2. Copie todo o conteúdo de [`supabase/schema.sql`](./supabase/schema.sql) deste repositório, cole e clique em **Run**.
3. Um aviso de "operação destrutiva" pode aparecer (por causa dos `drop policy if exists`) — é esperado e seguro, pode confirmar.
4. A última consulta do script mostra uma tabela de conferência: todas as linhas devem ter `auth.uid()` na coluna `column_default`. Se algo aparecer como `NULL`, rode o script de novo.
5. O script cria as 13 tabelas do app, com as políticas de RLS e as permissões para o papel `authenticated`. Pode ser rodado de novo sem efeito colateral.

### 3. Criar seu usuário

Em **Authentication** → **Users** → **Add user**, informe e-mail e senha. Esse é o login que você vai usar no app.

Se for usar o **Mural** (recados compartilhados) com mais de uma pessoa, crie um usuário para cada uma em **Authentication** → **Users**.

### 4. Pegar as credenciais do projeto

Em **Project Settings** → **API**:
- Copie **Project URL**.
- Copie a chave **anon public** (em "Project API keys").

### 5. Configurar o frontend

Clone este repositório e edite `js/supabaseClient.js`:

```js
const SUPABASE_URL = "https://SEU-PROJETO.supabase.co";
const SUPABASE_ANON_KEY = "sua-chave-anon-aqui";
```

Se for usar o Mural, edite também a constante `MODERADOR_ID` em `js/mural.js` com o UUID do usuário que deve aparecer com o selo de "Moderador" (encontrado em **Authentication** → **Users** no Supabase).

### 6. Testar localmente

Abra `index.html` com a extensão **Live Server** do VS Code (evite abrir o arquivo direto com duplo clique — alguns navegadores bloqueiam requisições em páginas abertas via `file://`). Faça login com o usuário criado no passo 3.

### 7. Publicar (deploy)

1. Suba o repositório para o GitHub.
2. Crie conta em [vercel.com](https://vercel.com), entre com GitHub.
3. **Add New** → **Project** → selecione o repositório.
4. Framework Preset: **Other** (é HTML/CSS/JS puro, sem build).
5. Deploy. A cada `git push` no branch principal, a Vercel publica automaticamente.
6. Para instalar como app no celular, abra o site publicado (HTTPS é obrigatório para PWA) e use "Adicionar à tela inicial" (o app já sugere isso automaticamente no Android).

## Pontos de atenção conhecidos

- **Nomes de arquivo são case-sensitive na Vercel/Linux**, mesmo que não sejam no Windows. Sempre use letras minúsculas nos nomes dos arquivos (`home.html`, `diarios.html`, `js/diarios.js`, não `Home.html`).
- **Toda tabela com dados do usuário precisa de `user_id` com `default auth.uid()`**, de RLS ativado e de `grant` para o papel `authenticated`. Sem o default, o insert pelo app falha; sem o grant, a API devolve erro de permissão. O `schema.sql` já faz as três coisas.
- **O Supabase devolve no máximo 1.000 linhas por consulta, sem avisar.** O backup pagina por isso. Qualquer tela nova que possa passar desse número de linhas precisa de `.range()` com `.order("id")` estável.
- **Datas locais**: o app monta datas `AAAA-MM-DD` pelo fuso do navegador (`getFullYear`/`getMonth`/`getDate`). Não use `toISOString().slice(0, 10)`: ele converte para UTC e devolve o dia seguinte depois das 21h no horário de Brasília.
- Colunas `recorrencia` e `dia_semana` em `compromissos` guardam metadados da repetição, mas não são a fonte da verdade — cada ocorrência de uma série recorrente é uma linha própria, agrupada por `serie_id`.
- Em `diarios`, o tipo (`dieta`, `treino` ou `livre`) não muda depois de criado: calorias e macros só existem em dieta, e exercícios só em treino.
- O **Mural** identifica o "moderador" por um UUID fixo (`MODERADOR_ID`) escrito direto no código (`js/mural.js`), em vez de vir de uma coluna/flag no banco. Funciona, mas exige editar o código para trocar quem é moderador.