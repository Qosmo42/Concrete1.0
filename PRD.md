# PRD — Finanpy

**Sistema de Gestão de Finanças Pessoais**

| Campo | Valor |
|---|---|
| Produto | Finanpy |
| Tipo de documento | PRD (Product Requirement Document) |
| Versão | 1.0 |
| Data | 19/12/2026 |
| Status | Em definição |
| Stack principal | Python + Django (full stack) + Django Template Language + TailwindCSS + SQLite |

---

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Sobre o produto](#2-sobre-o-produto)
3. [Propósito](#3-propósito)
4. [Público alvo](#4-público-alvo)
5. [Objetivos](#5-objetivos)
6. [Requisitos funcionais](#6-requisitos-funcionais)
7. [Requisitos não-funcionais](#7-requisitos-não-funcionais)
8. [Arquitetura técnica](#8-arquitetura-técnica)
9. [Design system](#9-design-system)
10. [User stories](#10-user-stories)
11. [Métricas de sucesso](#11-métricas-de-sucesso)
12. [Riscos e mitigações](#12-riscos-e-mitigações)
13. [Lista de tarefas](#13-lista-de-tarefas)

---

## 1. Visão geral

O **Finanpy** é uma aplicação web de gestão de finanças pessoais, construída com Django full stack, que permite ao usuário cadastrar suas contas bancárias, organizar categorias de lançamentos e registrar transações de entrada e saída, acompanhando tudo em um dashboard central.

O projeto segue uma filosofia **simples e enxuta**: sem over engineering, usando ao máximo os recursos nativos do Django (Class Based Views, sistema de autenticação, admin, messages, paginação), com frontend renderizado no servidor via Django Template Language e estilizado com TailwindCSS em um tema escuro, moderno e responsivo.

**Escopo da versão 1.0:**

- Site público de apresentação com acesso a cadastro e login.
- Cadastro e login de usuários por **email** (sem username).
- Perfil do usuário.
- CRUD de contas bancárias.
- CRUD de categorias de transações.
- CRUD de transações (entradas e saídas).
- Dashboard com resumo financeiro.

**Fora do escopo inicial (sprints finais):** testes automatizados e Docker.

---

## 2. Sobre o produto

O Finanpy é composto por duas áreas:

| Área | Acesso | Conteúdo |
|---|---|---|
| **Site público** | Qualquer visitante | Página de apresentação do produto com chamadas para "Cadastre-se" e "Entrar" |
| **Área logada** | Usuários autenticados | Dashboard, contas bancárias, categorias, transações e perfil |

Cada usuário enxerga e manipula **apenas os seus próprios dados**. O saldo de cada conta é calculado a partir do saldo inicial informado e das transações registradas, eliminando a necessidade de ajustes manuais e evitando inconsistências.

Toda a interface é apresentada em **português brasileiro**, enquanto o código-fonte é escrito em **inglês**.

---

## 3. Propósito

Oferecer uma ferramenta direta e agradável de usar para que pessoas consigam **saber para onde vai o seu dinheiro**, respondendo a três perguntas básicas:

1. **Quanto eu tenho?** — saldo consolidado e por conta.
2. **Quanto entrou e quanto saiu?** — totais de entradas e saídas no mês.
3. **Com o que eu gasto?** — transações organizadas por categoria.

Do ponto de vista técnico, o propósito é entregar um projeto Django de referência: organizado em apps por domínio, legível, aderente à PEP 8 e fácil de manter e evoluir.

---

## 4. Público alvo

| Persona | Descrição | Necessidade principal |
|---|---|---|
| **Pessoa organizada iniciante** | Adulto de 20 a 40 anos que hoje controla gastos em planilha ou não controla | Registrar entradas e saídas de forma rápida e ver o saldo do mês |
| **Profissional com múltiplas contas** | Pessoa com conta corrente, poupança, carteira digital e investimentos | Visualizar o saldo de cada conta e o total consolidado |
| **Pessoa em reorganização financeira** | Quem quer entender os próprios hábitos de consumo | Classificar gastos por categoria e consultar o histórico |

Características comuns: usuários brasileiros, acessando por desktop e celular, sem conhecimento técnico ou contábil.

---

## 5. Objetivos

### 5.1 Objetivos de produto

- **O1** — Permitir que um novo usuário se cadastre e registre sua primeira transação em menos de 3 minutos.
- **O2** — Exibir, no dashboard, saldo total, entradas do mês, saídas do mês e resultado do mês sem nenhuma configuração extra.
- **O3** — Garantir isolamento total de dados entre usuários.
- **O4** — Oferecer uma experiência visual consistente em todas as telas, desktop e mobile.

### 5.2 Objetivos técnicos

- **T1** — Usar Django full stack com Class Based Views e recursos nativos sempre que possível.
- **T2** — Separar os domínios em apps: `users`, `profiles`, `accounts`, `categories`, `transactions`.
- **T3** — Manter código simples, em inglês, com aspas simples e aderente à PEP 8.
- **T4** — Todas as models com `created_at` e `updated_at`.
- **T5** — Usar apenas SQLite padrão do Django.

---

## 6. Requisitos funcionais

### 6.1 Site público

| ID | Requisito |
|---|---|
| RF01 | O sistema deve exibir uma página inicial pública (landing page) apresentando o Finanpy. |
| RF02 | A landing page deve conter botões de "Cadastre-se" e "Entrar" no cabeçalho e na seção principal. |
| RF03 | Usuários já autenticados que acessarem a landing page devem ver o botão "Ir para o dashboard" no lugar de "Entrar". |

### 6.2 Autenticação e usuários (`users`)

| ID | Requisito |
|---|---|
| RF04 | O usuário deve poder se cadastrar informando nome, email, senha e confirmação de senha. |
| RF05 | O email deve ser único no sistema e é o identificador de login (não existe username). |
| RF06 | O login deve ser feito com email e senha, usando o sistema de autenticação nativo do Django. |
| RF07 | Após o cadastro, o usuário deve ser autenticado automaticamente e redirecionado ao dashboard. |
| RF08 | Após o login, o usuário deve ser redirecionado ao dashboard. |
| RF09 | O usuário deve poder sair do sistema (logout), sendo redirecionado para a landing page. |
| RF10 | Todas as páginas da área logada devem exigir autenticação, redirecionando para o login quando necessário. |

### 6.3 Perfil (`profiles`)

| ID | Requisito |
|---|---|
| RF11 | Um perfil deve ser criado automaticamente quando um usuário é cadastrado (via signal em `profiles/signals.py`). |
| RF12 | O usuário deve poder visualizar e editar seu perfil (nome completo e telefone). |

### 6.4 Contas bancárias (`accounts`)

| ID | Requisito |
|---|---|
| RF13 | O usuário deve poder cadastrar contas bancárias com nome, banco, tipo de conta e saldo inicial. |
| RF14 | Tipos de conta: Conta corrente, Poupança, Carteira e Investimento. |
| RF15 | O usuário deve poder listar, editar e excluir suas contas. |
| RF16 | O saldo atual de cada conta deve ser calculado como: saldo inicial + entradas − saídas. |
| RF17 | Não deve ser possível excluir uma conta que possua transações; o sistema deve exibir uma mensagem explicativa. |

### 6.5 Categorias (`categories`)

| ID | Requisito |
|---|---|
| RF18 | O usuário deve poder cadastrar categorias com nome, tipo (Entrada ou Saída) e cor. |
| RF19 | O usuário deve poder listar, editar e excluir suas categorias. |
| RF20 | O nome da categoria deve ser único por usuário e tipo. |
| RF21 | Não deve ser possível excluir uma categoria que possua transações; o sistema deve exibir uma mensagem explicativa. |

### 6.6 Transações (`transactions`)

| ID | Requisito |
|---|---|
| RF22 | O usuário deve poder registrar transações com tipo (Entrada/Saída), valor, data, descrição, conta e categoria. |
| RF23 | Os campos de conta e categoria devem listar apenas registros do próprio usuário. |
| RF24 | A categoria escolhida deve ser do mesmo tipo da transação (Entrada ou Saída). |
| RF25 | O valor deve ser sempre positivo; o tipo define se soma ou subtrai do saldo. |
| RF26 | O usuário deve poder listar transações com paginação, ordenadas da mais recente para a mais antiga. |
| RF27 | A listagem deve permitir filtrar por período (data inicial e final), tipo, conta e categoria. |
| RF28 | O usuário deve poder editar e excluir transações. |

### 6.7 Dashboard

| ID | Requisito |
|---|---|
| RF29 | O dashboard deve exibir: saldo total (soma de todas as contas), entradas do mês, saídas do mês e resultado do mês. |
| RF30 | O dashboard deve exibir as últimas transações registradas. |
| RF31 | O dashboard deve exibir a lista de contas com seus saldos atuais. |
| RF32 | O dashboard deve exibir atalhos para "Nova transação", "Nova conta" e "Nova categoria". |
| RF33 | Quando não houver dados, o dashboard deve exibir estados vazios orientando o usuário sobre o próximo passo. |

### 6.8 Feedback ao usuário

| ID | Requisito |
|---|---|
| RF34 | Toda ação de criação, edição e exclusão deve exibir uma mensagem de sucesso ou erro (Django messages). |
| RF35 | Exclusões devem passar por uma tela de confirmação. |

### 6.9 Flowchart de fluxos de UX

```mermaid
flowchart TD
    A["Visitante acessa o site"] --> B["Landing page pública"]
    B --> C{"Possui conta?"}
    C -- "Não" --> D["Cadastre-se"]
    C -- "Sim" --> E["Entrar"]

    D --> D1["Preenche nome, email, senha e confirmação"]
    D1 --> D2{"Dados válidos?"}
    D2 -- "Não" --> D3["Exibe erros no formulário"]
    D3 --> D1
    D2 -- "Sim" --> D4["Cria usuário + perfil via signal"]
    D4 --> D5["Login automático"]
    D5 --> F["Dashboard"]

    E --> E1["Preenche email e senha"]
    E1 --> E2{"Credenciais válidas?"}
    E2 -- "Não" --> E3["Exibe erro de autenticação"]
    E3 --> E1
    E2 -- "Sim" --> F

    F --> G["Contas bancárias"]
    F --> H["Categorias"]
    F --> I["Transações"]
    F --> J["Perfil"]
    F --> K["Sair"]

    G --> G1["Listar contas"]
    G1 --> G2["Criar / Editar conta"]
    G1 --> G3["Excluir conta"]
    G3 --> G4{"Possui transações?"}
    G4 -- "Sim" --> G5["Bloqueia e exibe mensagem"]
    G4 -- "Não" --> G6["Confirma e exclui"]

    H --> H1["Listar categorias"]
    H1 --> H2["Criar / Editar categoria"]
    H1 --> H3["Excluir categoria"]
    H3 --> H4{"Possui transações?"}
    H4 -- "Sim" --> H5["Bloqueia e exibe mensagem"]
    H4 -- "Não" --> H6["Confirma e exclui"]

    I --> I1["Listar e filtrar transações"]
    I1 --> I2["Criar / Editar transação"]
    I2 --> I3{"Possui conta e categoria?"}
    I3 -- "Não" --> I4["Estado vazio orienta a criar conta/categoria"]
    I3 -- "Sim" --> I5["Salva e atualiza saldos"]
    I5 --> F
    I1 --> I6["Excluir transação com confirmação"]

    J --> J1["Visualizar e editar perfil"]

    K --> B
```

---

## 7. Requisitos não-funcionais

| ID | Categoria | Requisito |
|---|---|---|
| RNF01 | Stack | Django full stack, frontend com Django Template Language e TailwindCSS. |
| RNF02 | Banco de dados | Apenas SQLite padrão do Django. |
| RNF03 | Simplicidade | Sem over engineering; não adicionar bibliotecas ou funcionalidades fora do escopo. |
| RNF04 | Padrões de código | Código em inglês, PEP 8, aspas simples sempre que possível. |
| RNF05 | Recursos nativos | Preferir Class Based Views (`ListView`, `CreateView`, `UpdateView`, `DeleteView`, `TemplateView`, `LoginView`, `LogoutView`) e recursos nativos do Django. |
| RNF06 | Organização | Cada domínio em sua própria app Django; signals sempre em `signals.py` da app correspondente. |
| RNF07 | Modelagem | Toda model deve ter `created_at` (`auto_now_add=True`) e `updated_at` (`auto_now=True`). |
| RNF08 | Idioma | Toda informação exibida ao usuário em português brasileiro (`LANGUAGE_CODE = 'pt-br'`). |
| RNF09 | Fuso horário | `TIME_ZONE = 'America/Sao_Paulo'` com `USE_TZ = True`. |
| RNF10 | Formatação | Valores monetários exibidos no padrão brasileiro (R$ 1.234,56) e datas em dd/mm/aaaa. |
| RNF11 | Segurança | Proteção CSRF nativa, senhas com hashers e validadores padrão do Django, isolamento de dados por usuário em todas as queries. |
| RNF12 | Autorização | Acesso a registros de outro usuário deve retornar 404. |
| RNF13 | Design | Tema escuro, moderno, com gradientes e paleta harmônica, seguindo o design system em todas as telas. |
| RNF14 | Responsividade | Layout funcional a partir de 360 px de largura (mobile first). |
| RNF15 | Performance | Páginas da área logada devem responder em menos de 500 ms com até 10 mil transações por usuário; usar `select_related` e agregações no banco. |
| RNF16 | Acessibilidade | Contraste adequado no tema escuro, labels em todos os inputs e foco visível em elementos interativos. |
| RNF17 | Entregas futuras | Testes automatizados e Docker apenas nas sprints finais. |

---

## 8. Arquitetura técnica

### 8.1 Stack

| Camada | Tecnologia | Observação |
|---|---|---|
| Linguagem | Python 3.12+ | |
| Framework | Django 6+ | Full stack |
| Templates | Django Template Language | Renderização no servidor |
| Estilo | TailwindCSS v4 (CLI) | Compilado para `static/css/output.css` |
| Fonte | Inter (Google Fonts) | |
| Banco de dados | SQLite | Padrão do Django |
| Autenticação | `django.contrib.auth` | User customizado com login por email |
| Feedback | `django.contrib.messages` | Alertas de sucesso/erro |
| Admin | `django.contrib.admin` | Gestão interna |
| Testes (sprint final) | `django.test` | Runner nativo |
| Containers (sprint final) | Docker + Docker Compose | |

### 8.2 Estrutura de diretórios

A estrutura inicial definida é mantida, com a adição dos arquivos estritamente necessários (`urls.py`, `forms.py`, `signals.py`, templates e estáticos):

```
finanpy
├── accounts                  # contas bancárias
│   ├── migrations/
│   ├── templates/accounts/
│   │   ├── account_list.html
│   │   ├── account_form.html
│   │   └── account_confirm_delete.html
│   ├── __init__.py
│   ├── admin.py
│   ├── apps.py
│   ├── forms.py
│   ├── models.py
│   ├── tests.py
│   ├── urls.py
│   └── views.py
├── categories                # categorias de lançamentos/transações
│   ├── migrations/
│   ├── templates/categories/
│   ├── __init__.py
│   ├── admin.py
│   ├── apps.py
│   ├── forms.py
│   ├── models.py
│   ├── tests.py
│   ├── urls.py
│   └── views.py
├── core                      # configurações globais do projeto
│   ├── __init__.py
│   ├── asgi.py
│   ├── forms.py              # StyledFormMixin (classes Tailwind dos inputs)
│   ├── settings.py
│   ├── urls.py
│   ├── views.py              # LandingView e DashboardView
│   └── wsgi.py
├── profiles                  # perfis de usuários
│   ├── migrations/
│   ├── templates/profiles/
│   ├── __init__.py
│   ├── admin.py
│   ├── apps.py
│   ├── forms.py
│   ├── models.py
│   ├── signals.py            # cria o Profile ao criar o User
│   ├── tests.py
│   ├── urls.py
│   └── views.py
├── transactions              # transações - entradas e saídas
│   ├── migrations/
│   ├── templates/transactions/
│   ├── __init__.py
│   ├── admin.py
│   ├── apps.py
│   ├── forms.py
│   ├── models.py
│   ├── tests.py
│   ├── urls.py
│   └── views.py
├── users                     # usuários - herdando de User padrão do Django
│   ├── migrations/
│   ├── templates/users/
│   │   ├── login.html
│   │   └── signup.html
│   ├── __init__.py
│   ├── admin.py
│   ├── apps.py
│   ├── forms.py
│   ├── managers.py           # UserManager com email como identificador
│   ├── models.py
│   ├── tests.py
│   ├── urls.py
│   └── views.py
├── templates                 # templates globais
│   ├── base.html             # HTML base (head, fontes, CSS)
│   ├── base_public.html      # layout do site público
│   ├── base_app.html         # layout da área logada (sidebar + topbar)
│   ├── landing.html
│   ├── dashboard.html
│   └── components/
│       ├── form_field.html
│       ├── messages.html
│       ├── empty_state.html
│       ├── pagination.html
│       └── page_header.html
├── static
│   └── css
│       ├── input.css         # entrada do Tailwind + @layer components
│       └── output.css        # gerado pelo Tailwind CLI
├── db.sqlite3
├── manage.py
├── package.json              # apenas para o Tailwind CLI
└── requirements.txt
```

### 8.3 Rotas

| Rota | View | Nome | Acesso |
|---|---|---|---|
| `/` | `LandingView` | `landing` | Público |
| `/signup/` | `SignUpView` | `signup` | Público |
| `/login/` | `EmailLoginView` | `login` | Público |
| `/logout/` | `LogoutView` (POST) | `logout` | Logado |
| `/dashboard/` | `DashboardView` | `dashboard` | Logado |
| `/profile/` | `ProfileUpdateView` | `profiles:update` | Logado |
| `/accounts/` | `AccountListView` | `accounts:list` | Logado |
| `/accounts/new/` | `AccountCreateView` | `accounts:create` | Logado |
| `/accounts/<pk>/edit/` | `AccountUpdateView` | `accounts:update` | Logado |
| `/accounts/<pk>/delete/` | `AccountDeleteView` | `accounts:delete` | Logado |
| `/categories/` | `CategoryListView` | `categories:list` | Logado |
| `/categories/new/` | `CategoryCreateView` | `categories:create` | Logado |
| `/categories/<pk>/edit/` | `CategoryUpdateView` | `categories:update` | Logado |
| `/categories/<pk>/delete/` | `CategoryDeleteView` | `categories:delete` | Logado |
| `/transactions/` | `TransactionListView` | `transactions:list` | Logado |
| `/transactions/new/` | `TransactionCreateView` | `transactions:create` | Logado |
| `/transactions/<pk>/edit/` | `TransactionUpdateView` | `transactions:update` | Logado |
| `/transactions/<pk>/delete/` | `TransactionDeleteView` | `transactions:delete` | Logado |
| `/admin/` | Django Admin | — | Staff |

> Como existe uma app chamada `accounts`, as configurações `LOGIN_URL = 'login'`, `LOGIN_REDIRECT_URL = 'dashboard'` e `LOGOUT_REDIRECT_URL = 'landing'` devem ser definidas explicitamente para não depender do padrão `/accounts/login/` do Django.

### 8.4 Estrutura de dados

#### Diagrama entidade-relacionamento

```mermaid
erDiagram
    USER ||--|| PROFILE : "possui"
    USER ||--o{ ACCOUNT : "possui"
    USER ||--o{ CATEGORY : "possui"
    USER ||--o{ TRANSACTION : "registra"
    ACCOUNT ||--o{ TRANSACTION : "movimenta"
    CATEGORY ||--o{ TRANSACTION : "classifica"

    USER {
        int id PK
        string email UK "login do usuário"
        string first_name
        string last_name
        string password
        bool is_active
        bool is_staff
        bool is_superuser
        datetime last_login
        datetime date_joined
        datetime created_at
        datetime updated_at
    }

    PROFILE {
        int id PK
        int user_id FK "OneToOne, CASCADE"
        string full_name "max 150"
        string phone "max 20, opcional"
        datetime created_at
        datetime updated_at
    }

    ACCOUNT {
        int id PK
        int user_id FK "CASCADE"
        string name "max 100"
        string bank_name "max 100, opcional"
        string account_type "checking | savings | wallet | investment"
        decimal initial_balance "12,2 default 0"
        bool is_active "default true"
        datetime created_at
        datetime updated_at
    }

    CATEGORY {
        int id PK
        int user_id FK "CASCADE"
        string name "max 100"
        string category_type "income | expense"
        string color "hex, ex: #8b5cf6"
        datetime created_at
        datetime updated_at
    }

    TRANSACTION {
        int id PK
        int user_id FK "CASCADE"
        int account_id FK "PROTECT"
        int category_id FK "PROTECT"
        string transaction_type "income | expense"
        decimal amount "12,2 maior que 0"
        date transaction_date
        string description "max 255"
        datetime created_at
        datetime updated_at
    }
```

#### Diagrama de classes (models Django)

```mermaid
classDiagram
    class AbstractUser {
        <<Django>>
    }
    class User {
        +EmailField email unique
        +USERNAME_FIELD = 'email'
        +REQUIRED_FIELDS = []
        +objects UserManager
        +created_at
        +updated_at
    }
    class UserManager {
        +create_user(email, password, **extra_fields)
        +create_superuser(email, password, **extra_fields)
    }
    class Profile {
        +OneToOneField user
        +CharField full_name
        +CharField phone
        +created_at
        +updated_at
    }
    class Account {
        +ForeignKey user
        +CharField name
        +CharField bank_name
        +CharField account_type
        +DecimalField initial_balance
        +BooleanField is_active
        +current_balance() Decimal
        +created_at
        +updated_at
    }
    class Category {
        +ForeignKey user
        +CharField name
        +CharField category_type
        +CharField color
        +created_at
        +updated_at
    }
    class Transaction {
        +ForeignKey user
        +ForeignKey account
        +ForeignKey category
        +CharField transaction_type
        +DecimalField amount
        +DateField transaction_date
        +CharField description
        +created_at
        +updated_at
    }

    AbstractUser <|-- User
    User --> UserManager
    User "1" -- "1" Profile
    User "1" -- "*" Account
    User "1" -- "*" Category
    User "1" -- "*" Transaction
    Account "1" -- "*" Transaction
    Category "1" -- "*" Transaction
```

#### Regras de modelagem

- **User**: herda de `AbstractUser`, com `username = None`, `email` único, `USERNAME_FIELD = 'email'` e `REQUIRED_FIELDS = []`. `AUTH_USER_MODEL = 'users.User'`.
- **Choices**: valores em inglês no banco, rótulos em português na interface (ex.: `('income', 'Entrada')`, `('expense', 'Saída')`). Definidos com `models.TextChoices`.
- **Saldo**: não é armazenado. `Account.current_balance` é calculado com `aggregate(Sum(...))` sobre as transações, evitando inconsistências.
- **Unicidade**: `Category` com `UniqueConstraint(fields=['user', 'name', 'category_type'])`.
- **Integridade**: `Transaction.account` e `Transaction.category` com `on_delete=models.PROTECT`.
- **Ordenação padrão**: `Transaction` por `['-transaction_date', '-created_at']`; `Account` e `Category` por `['name']`.
- **verbose_name** e **verbose_name_plural** das models e campos em português.

---

## 9. Design system

### 9.1 Princípios

1. **Escuro e calmo**: fundo quase preto com superfícies em camadas de cinza azulado.
2. **Gradiente como assinatura**: o gradiente violeta → índigo → ciano identifica ações principais, destaques e a marca.
3. **Cor com significado**: verde esmeralda para entradas, rosa para saídas, âmbar para alertas.
4. **Consistência total**: todas as telas usam os mesmos componentes definidos em `static/css/input.css` (`@layer components`) e nos templates de `templates/components/`.

### 9.2 Paleta de cores

| Token | Uso | Classe Tailwind | Hex |
|---|---|---|---|
| `bg-base` | Fundo da página | `bg-slate-950` | `#020617` |
| `bg-surface` | Cards, sidebar, tabelas | `bg-slate-900` | `#0f172a` |
| `bg-surface-2` | Inputs, hovers, linhas alternadas | `bg-slate-800` | `#1e293b` |
| `border` | Bordas e divisores | `border-slate-800` | `#1e293b` |
| `border-strong` | Bordas de inputs | `border-slate-700` | `#334155` |
| `primary` | Cor principal | `violet-500` | `#8b5cf6` |
| `primary-2` | Meio do gradiente | `indigo-500` | `#6366f1` |
| `accent` | Fim do gradiente, links | `cyan-400` | `#22d3ee` |
| `success` / entrada | Valores positivos | `emerald-400` | `#34d399` |
| `danger` / saída | Valores negativos, exclusão | `rose-400` / `rose-500` | `#fb7185` / `#f43f5e` |
| `warning` | Avisos | `amber-400` | `#fbbf24` |
| `text` | Texto principal | `text-slate-100` | `#f1f5f9` |
| `text-muted` | Texto secundário | `text-slate-400` | `#94a3b8` |
| `text-subtle` | Placeholders, legendas | `text-slate-500` | `#64748b` |

**Gradientes:**

| Nome | Classes |
|---|---|
| Gradiente principal (botões, marca) | `bg-gradient-to-r from-violet-500 via-indigo-500 to-cyan-400` |
| Gradiente de texto (títulos de destaque) | `bg-gradient-to-r from-violet-400 via-indigo-300 to-cyan-300 bg-clip-text text-transparent` |
| Brilho de fundo (landing/hero) | `bg-[radial-gradient(ellipse_at_top,_rgba(139,92,246,0.25),_transparent_60%)]` |
| Card de destaque (saldo total) | `bg-gradient-to-br from-violet-600/30 via-indigo-600/20 to-cyan-500/10 border border-violet-500/30` |

### 9.3 Tipografia

| Elemento | Classes |
|---|---|
| Fonte | Inter (Google Fonts) via `font-sans`, configurada com `--font-sans: 'Inter', ui-sans-serif, system-ui, sans-serif;` no `@theme` |
| Título de página (H1) | `text-2xl md:text-3xl font-bold tracking-tight text-slate-100` |
| Título de seção (H2) | `text-lg font-semibold text-slate-100` |
| Título de card (H3) | `text-sm font-medium text-slate-400` |
| Valor de destaque | `text-2xl md:text-3xl font-bold tabular-nums` |
| Corpo | `text-sm text-slate-300` |
| Legenda | `text-xs text-slate-500` |
| Hero (landing) | `text-4xl md:text-6xl font-extrabold tracking-tight` |

Valores monetários sempre com `tabular-nums` para alinhamento.

### 9.4 Componentes (definidos em `static/css/input.css`)

```css
@import "tailwindcss";

@source "../../templates";
@source "../../**/templates";

@theme {
    --font-sans: 'Inter', ui-sans-serif, system-ui, sans-serif;
}

@layer components {
    /* Botões */
    .btn { @apply inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:opacity-50 disabled:cursor-not-allowed; }
    .btn-primary { @apply btn bg-gradient-to-r from-violet-500 via-indigo-500 to-cyan-400 text-white shadow-lg shadow-violet-500/20 hover:brightness-110; }
    .btn-secondary { @apply btn bg-slate-800 text-slate-100 border border-slate-700 hover:bg-slate-700; }
    .btn-ghost { @apply btn text-slate-300 hover:bg-slate-800 hover:text-white; }
    .btn-danger { @apply btn bg-rose-500/10 text-rose-400 border border-rose-500/30 hover:bg-rose-500/20; }
    .btn-sm { @apply px-3 py-1.5 text-xs rounded-lg; }

    /* Formulários */
    .form-label { @apply mb-1.5 block text-sm font-medium text-slate-300; }
    .form-input { @apply block w-full rounded-xl border border-slate-700 bg-slate-800/60 px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 transition focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/30; }
    .form-select { @apply form-input appearance-none pr-10; }
    .form-checkbox { @apply h-4 w-4 rounded border-slate-600 bg-slate-800 text-violet-500 focus:ring-violet-500/30; }
    .form-color { @apply h-11 w-16 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 p-1; }
    .form-error { @apply mt-1.5 text-xs text-rose-400; }
    .form-help { @apply mt-1.5 text-xs text-slate-500; }
    .form-input-error { @apply border-rose-500 focus:border-rose-500 focus:ring-rose-500/30; }

    /* Cards */
    .card { @apply rounded-2xl border border-slate-800 bg-slate-900/80 p-5 md:p-6 shadow-xl shadow-black/20; }
    .card-highlight { @apply rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-600/30 via-indigo-600/20 to-cyan-500/10 p-5 md:p-6; }

    /* Tabelas */
    .table-wrapper { @apply overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/80; }
    .table { @apply min-w-full divide-y divide-slate-800 text-sm; }
    .table th { @apply px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400; }
    .table td { @apply px-4 py-3 text-slate-300 whitespace-nowrap; }
    .table tbody tr { @apply transition hover:bg-slate-800/50; }

    /* Badges */
    .badge { @apply inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium; }
    .badge-income { @apply badge bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/30; }
    .badge-expense { @apply badge bg-rose-500/10 text-rose-400 ring-1 ring-rose-500/30; }
    .badge-neutral { @apply badge bg-slate-700/50 text-slate-300 ring-1 ring-slate-600; }

    /* Alertas (Django messages) */
    .alert { @apply flex items-start gap-3 rounded-xl border px-4 py-3 text-sm; }
    .alert-success { @apply alert border-emerald-500/30 bg-emerald-500/10 text-emerald-300; }
    .alert-error { @apply alert border-rose-500/30 bg-rose-500/10 text-rose-300; }
    .alert-warning { @apply alert border-amber-500/30 bg-amber-500/10 text-amber-300; }
    .alert-info { @apply alert border-cyan-500/30 bg-cyan-500/10 text-cyan-300; }

    /* Navegação */
    .nav-link { @apply flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400 transition hover:bg-slate-800 hover:text-slate-100; }
    .nav-link-active { @apply nav-link bg-gradient-to-r from-violet-500/20 to-cyan-400/10 text-white ring-1 ring-violet-500/30; }

    /* Valores */
    .amount-income { @apply font-semibold tabular-nums text-emerald-400; }
    .amount-expense { @apply font-semibold tabular-nums text-rose-400; }
}
```

> Observação: no Tailwind v4, se o `@apply` de uma classe de componente dentro de outra não for suportado na versão utilizada, repetir as utilidades base diretamente em cada variante.

### 9.5 Padrão de botões

| Variante | Uso | Exemplo |
|---|---|---|
| `btn-primary` | Ação principal da tela (Salvar, Nova transação, Entrar, Cadastre-se) | `<button type='submit' class='btn-primary'>Salvar</button>` |
| `btn-secondary` | Ação secundária (Cancelar, Voltar, Filtrar) | `<a href='...' class='btn-secondary'>Cancelar</a>` |
| `btn-ghost` | Ações discretas (Editar em tabelas, links do menu) | `<a class='btn-ghost btn-sm'>Editar</a>` |
| `btn-danger` | Ações destrutivas (Excluir) | `<button class='btn-danger'>Excluir</button>` |

Regras: no máximo **um** `btn-primary` por área visual; em formulários, ordem **Cancelar (secundário) → Salvar (primário)**, alinhados à direita; em mobile, botões de formulário ocupam a largura total (`w-full sm:w-auto`).

### 9.6 Inputs e forms

- Todo campo é renderizado pelo componente `templates/components/form_field.html` (label + input + ajuda + erro).
- As classes dos widgets são aplicadas por um `StyledFormMixin` em `core/forms.py`, que percorre `self.fields` e define `widget.attrs['class']` conforme o tipo de widget (`form-input`, `form-select`, `form-checkbox`, `form-color`), adicionando `form-input-error` quando o campo tem erro.
- Datas usam `DateInput(attrs={'type': 'date'})` e cores usam `TextInput(attrs={'type': 'color'})`.
- Erros gerais (`non_field_errors`) aparecem no topo do formulário como `alert-error`.

**Componente `form_field.html`:**

```html
<div>
    <label for='{{ field.id_for_label }}' class='form-label'>{{ field.label }}</label>
    {{ field }}
    {% if field.help_text %}<p class='form-help'>{{ field.help_text }}</p>{% endif %}
    {% for error in field.errors %}<p class='form-error'>{{ error }}</p>{% endfor %}
</div>
```

**Layout de formulário:**

```html
<form method='post' class='card space-y-5 max-w-2xl'>
    {% csrf_token %}
    <div class='grid grid-cols-1 gap-5 md:grid-cols-2'>
        {% for field in form %}
            {% include 'components/form_field.html' %}
        {% endfor %}
    </div>
    <div class='flex flex-col-reverse gap-3 sm:flex-row sm:justify-end'>
        <a href='{{ cancel_url }}' class='btn-secondary w-full sm:w-auto'>Cancelar</a>
        <button type='submit' class='btn-primary w-full sm:w-auto'>Salvar</button>
    </div>
</form>
```

### 9.7 Grids e layout

| Contexto | Classes |
|---|---|
| Container da área logada | `mx-auto w-full max-w-7xl px-4 py-6 md:px-8 md:py-8` |
| Container do site público | `mx-auto max-w-6xl px-4 md:px-8` |
| Cards de resumo (dashboard) | `grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4` |
| Conteúdo dashboard (últimas transações + contas) | `grid grid-cols-1 gap-6 lg:grid-cols-3` (transações em `lg:col-span-2`) |
| Formulários | `grid grid-cols-1 gap-5 md:grid-cols-2` |
| Filtros da listagem | `grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5` |
| Cards de recursos (landing) | `grid grid-cols-1 gap-6 md:grid-cols-3` |
| Espaçamento vertical entre seções | `space-y-6 md:space-y-8` |

**Layout da área logada (`base_app.html`):**

- **Desktop (≥ lg):** sidebar fixa à esquerda (`w-64 bg-slate-900 border-r border-slate-800`) + área de conteúdo com topbar.
- **Mobile (< lg):** topbar com logo e botão de menu; a sidebar abre como gaveta sobreposta (controlada por um `<details>`/`<summary>` ou um pequeno trecho de JavaScript inline, sem bibliotecas).

### 9.8 Menus

**Sidebar (área logada)** — itens na ordem:

1. Dashboard
2. Transações
3. Contas
4. Categorias
5. Perfil
6. Sair (formulário POST para `logout`, estilizado como `nav-link`)

O item ativo usa `nav-link-active`, definido comparando `request.resolver_match.app_name` / `url_name`.

**Topbar (área logada):** título da página à esquerda; à direita, botão `btn-primary btn-sm` "Nova transação" e o nome do usuário.

**Header (site público):** logo à esquerda; à direita, `btn-ghost` "Entrar" e `btn-primary` "Cadastre-se". Fundo `bg-slate-950/80 backdrop-blur border-b border-slate-800`, fixo no topo.

### 9.9 Outros componentes

| Componente | Arquivo | Descrição |
|---|---|---|
| Logo | inline em `base_public.html` / `base_app.html` | Quadrado `rounded-xl` com gradiente principal e a letra "F" + texto "Finanpy" |
| Mensagens | `components/messages.html` | Itera `messages` e mapeia `message.tags` para `alert-success`, `alert-error`, etc. |
| Estado vazio | `components/empty_state.html` | Card centralizado com título, texto e botão de ação (parâmetros via `{% include ... with %}`) |
| Paginação | `components/pagination.html` | Botões "Anterior" / "Próxima" e "Página X de Y", preservando os filtros na querystring |
| Cabeçalho de página | `components/page_header.html` | H1 + subtítulo + slot de botão de ação |
| Cor da categoria | inline | Bolinha `h-2.5 w-2.5 rounded-full` com `style='background-color: {{ category.color }}'` |

### 9.10 Formatação de dados na interface

- Moeda: `R$ {{ value|floatformat:'2g' }}` com `USE_THOUSAND_SEPARATOR = True` → `R$ 1.234,56`.
- Data: `{{ value|date:'d/m/Y' }}`.
- Saídas exibidas com sinal negativo e `amount-expense`; entradas com sinal positivo e `amount-income`.

---

## 10. User stories

### Épico 1 — Site público e autenticação

**US01 — Conhecer o produto**
> Como visitante, quero ver uma página de apresentação do Finanpy, para entender o que o sistema faz antes de me cadastrar.

Critérios de aceite:
- [ ] A rota `/` é acessível sem login.
- [ ] A página apresenta título, descrição, seção de recursos e chamadas para ação.
- [ ] Existem botões "Cadastre-se" e "Entrar" no header e no hero.
- [ ] A página é responsiva e segue o design system.

**US02 — Criar conta**
> Como visitante, quero me cadastrar com meu email e senha, para começar a usar o sistema.

Critérios de aceite:
- [ ] O formulário pede nome, email, senha e confirmação de senha.
- [ ] Email já cadastrado exibe a mensagem "Já existe um usuário com este email."
- [ ] Senhas fracas ou diferentes exibem os erros dos validadores do Django em português.
- [ ] Após o cadastro, o usuário é autenticado e redirecionado ao dashboard.
- [ ] Um perfil é criado automaticamente para o novo usuário.

**US03 — Entrar no sistema**
> Como usuário cadastrado, quero entrar com meu email e senha, para acessar minhas finanças.

Critérios de aceite:
- [ ] O formulário de login tem os campos "Email" e "Senha".
- [ ] Credenciais inválidas exibem uma mensagem de erro em português, sem revelar qual campo está errado.
- [ ] Login bem-sucedido redireciona para o dashboard.
- [ ] Usuário já logado que acessa `/login/` é redirecionado ao dashboard.

**US04 — Sair do sistema**
> Como usuário logado, quero sair do sistema, para proteger meus dados em dispositivos compartilhados.

Critérios de aceite:
- [ ] O botão "Sair" está disponível na sidebar.
- [ ] O logout é feito via POST com CSRF.
- [ ] Após sair, o usuário é redirecionado para a landing page.

### Épico 2 — Perfil

**US05 — Editar meu perfil**
> Como usuário, quero editar meu nome completo e telefone, para manter meus dados atualizados.

Critérios de aceite:
- [ ] A página de perfil exibe o email (somente leitura), nome completo e telefone.
- [ ] Ao salvar, é exibida a mensagem "Perfil atualizado com sucesso."
- [ ] O usuário só consegue editar o próprio perfil.

### Épico 3 — Contas bancárias

**US06 — Cadastrar conta bancária**
> Como usuário, quero cadastrar minhas contas bancárias, para controlar o saldo de cada uma.

Critérios de aceite:
- [ ] O formulário tem nome, banco, tipo de conta e saldo inicial.
- [ ] O tipo de conta é um select com Conta corrente, Poupança, Carteira e Investimento.
- [ ] O saldo inicial aceita valores com duas casas decimais (inclusive negativos e zero).
- [ ] Após salvar, o usuário volta para a listagem com mensagem de sucesso.

**US07 — Visualizar minhas contas**
> Como usuário, quero ver a lista das minhas contas com o saldo atual, para saber quanto tenho em cada uma.

Critérios de aceite:
- [ ] A listagem mostra nome, banco, tipo e saldo atual formatado em R$.
- [ ] O saldo atual considera saldo inicial + entradas − saídas.
- [ ] Apenas as contas do usuário logado são exibidas.
- [ ] Sem contas, é exibido um estado vazio com o botão "Cadastrar conta".

**US08 — Editar e excluir conta**
> Como usuário, quero editar ou excluir uma conta, para manter meus dados corretos.

Critérios de aceite:
- [ ] Editar uma conta de outro usuário retorna 404.
- [ ] A exclusão exige confirmação.
- [ ] Contas com transações não podem ser excluídas e exibem a mensagem "Esta conta possui transações e não pode ser excluída."

### Épico 4 — Categorias

**US09 — Cadastrar categoria**
> Como usuário, quero criar categorias de entrada e saída, para organizar minhas transações.

Critérios de aceite:
- [ ] O formulário tem nome, tipo (Entrada/Saída) e cor.
- [ ] Não é permitido repetir o mesmo nome no mesmo tipo para o mesmo usuário.
- [ ] A cor é escolhida por um seletor de cor.

**US10 — Gerenciar categorias**
> Como usuário, quero listar, editar e excluir categorias, para manter minha organização.

Critérios de aceite:
- [ ] A listagem separa ou identifica visualmente categorias de entrada e saída (badges).
- [ ] Cada categoria exibe sua cor.
- [ ] Categorias com transações não podem ser excluídas e exibem mensagem explicativa.
- [ ] Sem categorias, é exibido um estado vazio com o botão "Criar categoria".

### Épico 5 — Transações

**US11 — Registrar transação**
> Como usuário, quero registrar uma entrada ou saída, para acompanhar meu dinheiro.

Critérios de aceite:
- [ ] O formulário tem tipo, valor, data, descrição, conta e categoria.
- [ ] A data vem preenchida com o dia atual.
- [ ] Contas e categorias exibidas pertencem apenas ao usuário logado.
- [ ] Valor menor ou igual a zero exibe o erro "Informe um valor maior que zero."
- [ ] Categoria de tipo diferente da transação exibe o erro "A categoria deve ser do mesmo tipo da transação."
- [ ] Sem contas ou categorias cadastradas, a tela orienta o usuário a cadastrá-las primeiro.

**US12 — Consultar transações**
> Como usuário, quero listar e filtrar minhas transações, para analisar meu histórico.

Critérios de aceite:
- [ ] A listagem mostra data, descrição, categoria (com cor), conta, tipo (badge) e valor.
- [ ] A listagem é paginada (20 itens por página) e ordenada da mais recente para a mais antiga.
- [ ] É possível filtrar por data inicial, data final, tipo, conta e categoria.
- [ ] Os filtros são mantidos ao trocar de página.
- [ ] O total de entradas e saídas do resultado filtrado é exibido.

**US13 — Editar e excluir transação**
> Como usuário, quero corrigir ou remover transações, para manter meus saldos corretos.

Critérios de aceite:
- [ ] Editar ou excluir transação de outro usuário retorna 404.
- [ ] A exclusão exige confirmação.
- [ ] Os saldos das contas refletem as alterações imediatamente.

### Épico 6 — Dashboard

**US14 — Ver resumo financeiro**
> Como usuário, quero ver um resumo das minhas finanças ao entrar, para entender rapidamente minha situação.

Critérios de aceite:
- [ ] Exibe saldo total, entradas do mês, saídas do mês e resultado do mês em cards.
- [ ] O resultado do mês fica verde quando positivo e rosa quando negativo.
- [ ] Exibe as 5 últimas transações com link "Ver todas".
- [ ] Exibe as contas com saldo atual.
- [ ] Exibe atalhos para nova transação, nova conta e nova categoria.
- [ ] Para um usuário novo, exibe estados vazios com orientação de primeiros passos.

---

## 11. Métricas de sucesso

### 11.1 KPIs de produto

| KPI | Definição | Meta |
|---|---|---|
| Taxa de ativação | % de usuários cadastrados que registram ao menos 1 transação em até 24 h | ≥ 60% |
| Tempo até primeira transação | Tempo médio entre o cadastro e a primeira transação | ≤ 3 min |
| Configuração completa | % de usuários com ≥ 1 conta e ≥ 3 categorias na primeira semana | ≥ 50% |
| Transações por usuário ativo | Média de transações registradas por usuário ativo por mês | ≥ 20 |

### 11.2 KPIs de usuário e engajamento

| KPI | Definição | Meta |
|---|---|---|
| Retenção D7 | % de usuários que voltam a logar 7 dias após o cadastro | ≥ 35% |
| Retenção D30 | % de usuários que voltam a logar 30 dias após o cadastro | ≥ 20% |
| Usuários ativos mensais (MAU) | Usuários com ao menos um login no mês | Crescimento mês a mês |
| Conversão da landing | % de visitantes da landing que concluem o cadastro | ≥ 10% |
| Uso em mobile | % de sessões em telas menores que 768 px | Monitorar (sem meta) |

### 11.3 KPIs técnicos e de qualidade

| KPI | Definição | Meta |
|---|---|---|
| Tempo de resposta | Tempo médio das páginas da área logada | < 500 ms |
| Erros 500 | Quantidade de erros de servidor por semana | 0 |
| Conformidade PEP 8 | Arquivos sem avisos no linter | 100% |
| Consistência visual | Telas usando exclusivamente componentes do design system | 100% |
| Cobertura de testes (sprint final) | Cobertura de models, forms e views | ≥ 80% |

> As métricas de produto e engajamento podem ser extraídas diretamente do banco (`date_joined`, `last_login`, `created_at` das transações) via consultas no shell ou no admin, sem ferramentas externas.

---

## 12. Riscos e mitigações

| # | Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|---|
| R1 | Criar o User customizado depois da primeira migração, gerando conflito com `auth.User` | Média | Alto | Criar a app `users` e definir `AUTH_USER_MODEL` **antes** do primeiro `migrate` (Sprint 0). |
| R2 | Vazamento de dados entre usuários por queries sem filtro | Média | Alto | Sobrescrever `get_queryset()` em todas as views filtrando por `request.user`; limitar querysets de selects nos forms; verificar acesso cruzado em QA. |
| R3 | Saldos inconsistentes | Baixa | Alto | Não armazenar saldo: calcular com agregação a partir do saldo inicial e das transações. |
| R4 | Exclusão de conta/categoria apagando histórico | Média | Alto | `on_delete=PROTECT` em `Transaction` e tratamento de `ProtectedError` com mensagem amigável. |
| R5 | Erros de arredondamento em valores monetários | Baixa | Médio | Usar `DecimalField(max_digits=12, decimal_places=2)` e `Decimal` em cálculos; nunca `float`. |
| R6 | Conflito da app `accounts` com a URL padrão de login do Django (`/accounts/login/`) | Média | Baixo | Definir `LOGIN_URL`, `LOGIN_REDIRECT_URL` e `LOGOUT_REDIRECT_URL` com nomes de rota. |
| R7 | Classes Tailwind não geradas por não estarem no caminho escaneado | Média | Médio | Declarar `@source` para `templates/` e `*/templates/`; rodar o CLI em modo `--watch` durante o desenvolvimento. |
| R8 | Inconsistência visual entre telas | Média | Médio | Centralizar classes em `@layer components` e componentes em `templates/components/`; checklist de revisão visual na sprint de polimento. |
| R9 | Over engineering / aumento de escopo | Média | Médio | Seguir estritamente este PRD; qualquer item novo vai para backlog futuro. |
| R10 | Regressões por ausência de testes nas sprints iniciais | Alta | Médio | Roteiro de testes manuais ao final de cada sprint; testes automatizados na Sprint 9. |
| R11 | Limitações do SQLite com concorrência | Baixa | Baixo | Uso pessoal e de baixa concorrência; documentar a limitação para evoluções futuras. |
| R12 | Textos em inglês vazando na interface (mensagens do Django, choices) | Média | Baixo | `LANGUAGE_CODE = 'pt-br'`, `verbose_name` em português e labels de choices em português. |

---

## 13. Lista de tarefas

**Legenda:** marque `[X]` conforme a conclusão. Uma tarefa só é marcada quando todas as suas subtarefas estiverem concluídas.

---

### [X] Sprint 0 — Setup do projeto

- [X] **0.1 Preparar o ambiente de desenvolvimento**
  - [X ] **0.1.1** Criar a pasta raiz `finanpy` e inicializar um repositório Git.
    - Criar `.gitignore` com `__pycache__/`, `*.pyc`, `.venv/`, `db.sqlite3`, `node_modules/`, `static/css/output.css`, `.env`.
  - [X ] **0.1.2** Criar o ambiente virtual com `python -m venv .venv` e ativá-lo.
  - [X ] **0.1.3** Instalar Django 5.2 com `pip install "django>=5.2,<5.3"`.
  - [ X] **0.1.4** Gerar `requirements.txt` com `pip freeze > requirements.txt`.

- [ X] **0.2 Criar o projeto Django**
  - [ X] **0.2.1** Executar `django-admin startproject core .` para criar o projeto `core` na raiz.
  - [ X] **0.2.2** Confirmar a estrutura: `manage.py` na raiz e `core/` com `settings.py`, `urls.py`, `asgi.py`, `wsgi.py`.

- [X] **0.3 Criar as apps de domínio**
  - [ X] **0.3.1** Executar `python manage.py startapp users`.
  - [ X] **0.3.2** Executar `python manage.py startapp profiles`.
  - [ X] **0.3.3** Executar `python manage.py startapp accounts`.
  - [ X] **0.3.4** Executar `python manage.py startapp categories`.
  - [ X] **0.3.5** Executar `python manage.py startapp transactions`.
  - [ X] **0.3.6** Registrar as 5 apps em `INSTALLED_APPS` (após as apps do Django).
  - [X] **0.3.7** Ajustar o `verbose_name` de cada `AppConfig` em português (Usuários, Perfis, Contas, Categorias, Transações).

- [X] **0.4 Configurar o `settings.py`**
  - [X] **0.4.1** Definir `LANGUAGE_CODE = 'pt-br'`.
  - [X] **0.4.2** Definir `TIME_ZONE = 'America/Sao_Paulo'` e manter `USE_TZ = True`.
  - [X] **0.4.3** Definir `USE_THOUSAND_SEPARATOR = True`.
  - [X] **0.4.4** Adicionar `BASE_DIR / 'templates'` em `TEMPLATES['DIRS']` e manter `APP_DIRS = True`.
  - [X] **0.4.5** Configurar `STATIC_URL = 'static/'` e `STATICFILES_DIRS = [BASE_DIR / 'static']`.
  - [X] **0.4.6** Definir `AUTH_USER_MODEL = 'users.User'`.
  - [X] **0.4.7** Definir `LOGIN_URL = 'login'`, `LOGIN_REDIRECT_URL = 'dashboard'` e `LOGOUT_REDIRECT_URL = 'landing'`.
  - [X] **0.4.8** Confirmar o banco SQLite padrão em `DATABASES`.
  - [X] **0.4.9** Revisar o arquivo para garantir aspas simples e PEP 8.

- [X] **0.5 Criar o model de usuário customizado (antes do primeiro migrate)**
  - [X] **0.5.1** Criar `users/managers.py` com `UserManager(BaseUserManager)`.
    - Implementar `_create_user(email, password, **extra_fields)`: valida email obrigatório, normaliza com `normalize_email`, define senha com `set_password` e salva.
    - Implementar `create_user` com `is_staff=False` e `is_superuser=False` por padrão.
    - Implementar `create_superuser` com `is_staff=True` e `is_superuser=True`, validando os dois flags.
  - [X] **0.5.2** Criar `User(AbstractUser)` em `users/models.py`.
    - `username = None`.
    - `email = models.EmailField('email', unique=True)`.
    - `created_at = models.DateTimeField('criado em', auto_now_add=True)`.
    - `updated_at = models.DateTimeField('atualizado em', auto_now=True)`.
    - `USERNAME_FIELD = 'email'` e `REQUIRED_FIELDS = []`.
    - `objects = UserManager()`.
    - `Meta` com `verbose_name = 'usuário'` e `verbose_name_plural = 'usuários'`.
    - `__str__` retornando o email.
  - [X] **0.5.3** Executar `python manage.py makemigrations users`.
  - [X] **0.5.4** Executar `python manage.py migrate` pela primeira vez.
  - [X] **0.5.5** Criar um superusuário com `python manage.py createsuperuser` (deve pedir apenas email e senha).

- [X] **0.6 Configurar o TailwindCSS**
  - [X] **0.6.1** Criar `package.json` com `npm init -y`.
  - [X] **0.6.2** Instalar `tailwindcss` e `@tailwindcss/cli` como dependências de desenvolvimento.
  - [X] **0.6.3** Criar `static/css/input.css` com `@import "tailwindcss";` e as diretivas `@source` para `templates/` e `*/templates/`.
  - [X] **0.6.4** Adicionar ao `package.json` os scripts:
    - `"dev": "npx @tailwindcss/cli -i ./static/css/input.css -o ./static/css/output.css --watch"`.
    - `"build": "npx @tailwindcss/cli -i ./static/css/input.css -o ./static/css/output.css --minify"`.
  - [X] **0.6.5** Rodar `npm run build` e confirmar a geração de `static/css/output.css`.

- [X] **0.7 Validar o setup**
  - [X] **0.7.1** Rodar `python manage.py check` sem erros.
  - [X] **0.7.2** Rodar `python manage.py runserver` e acessar `/admin/` com o superusuário.
  - [X] **0.7.3** Criar um `README.md` curto com os comandos para instalar, rodar o Tailwind e iniciar o servidor.

---

### [X] Sprint 1 — Design system e layouts base

- [X] **1.1 Definir tokens e componentes no CSS**
  - [X] **1.1.1** Adicionar o bloco `@theme` com a fonte Inter em `static/css/input.css`.
  - [X] **1.1.2** Implementar as classes de botões (`btn`, `btn-primary`, `btn-secondary`, `btn-ghost`, `btn-danger`, `btn-sm`) conforme a seção 9.4.
  - [X] **1.1.3** Implementar as classes de formulário (`form-label`, `form-input`, `form-select`, `form-checkbox`, `form-color`, `form-error`, `form-help`, `form-input-error`).
  - [X] **1.1.4** Implementar as classes de cards (`card`, `card-highlight`).
  - [X] **1.1.5** Implementar as classes de tabela (`table-wrapper`, `table`).
  - [X] **1.1.6** Implementar as classes de badges (`badge`, `badge-income`, `badge-expense`, `badge-neutral`).
  - [X] **1.1.7** Implementar as classes de alertas (`alert`, `alert-success`, `alert-error`, `alert-warning`, `alert-info`).
  - [X] **1.1.8** Implementar as classes de navegação (`nav-link`, `nav-link-active`) e de valores (`amount-income`, `amount-expense`).
  - [X] **1.1.9** Rodar `npm run build` e validar que não há erros de compilação.

- [X] **1.2 Criar o mixin de formulários estilizados**
  - [X] **1.2.1** Criar `core/forms.py` com a classe `StyledFormMixin`.
  - [X] **1.2.2** No `__init__`, percorrer `self.fields` e aplicar a classe conforme o widget:
    - `Select` → `form-select`; `CheckboxInput` → `form-checkbox`; input com `type='color'` → `form-color`; demais → `form-input`.
  - [X] **1.2.3** Adicionar `form-input-error` aos campos com erro quando o form estiver vinculado (`is_bound`) e houver `self.errors`.

- [X] **1.3 Criar o template HTML base**
  - [X] **1.3.1** Criar `templates/base.html` com `{% load static %}`, `<html lang='pt-BR'>` e `meta viewport`.
  - [X] **1.3.2** Incluir a fonte Inter via Google Fonts (`preconnect` + `link`).
  - [X] **1.3.3** Incluir `{% static 'css/output.css' %}`.
  - [X] **1.3.4** Definir `<body class='min-h-screen bg-slate-950 font-sans text-slate-100 antialiased'>`.
  - [X] **1.3.5** Definir os blocos `{% block title %}`, `{% block body %}` e `{% block extra_js %}`.
  - [X] **1.3.6** Definir o título padrão como `{% block title %}{% endblock %} | Finanpy`.

- [X] **1.4 Criar componentes reutilizáveis**
  - [X] **1.4.1** Criar `templates/components/messages.html` mapeando `message.tags` (`success`, `error`, `warning`, `info`) para as classes de alerta.
  - [X] **1.4.2** Criar `templates/components/form_field.html` (label, campo, ajuda e erros) conforme a seção 9.6.
  - [X] **1.4.3** Criar `templates/components/page_header.html` recebendo `title`, `subtitle`, `action_url` e `action_label`.
  - [X] **1.4.4** Criar `templates/components/empty_state.html` recebendo `title`, `text`, `action_url` e `action_label`.
  - [X] **1.4.5** Criar `templates/components/pagination.html` usando `page_obj` e preservando a querystring de filtros (sem o parâmetro `page`).

- [X] **1.5 Criar o layout do site público**
  - [X] **1.5.1** Criar `templates/base_public.html` estendendo `base.html`.
  - [X] **1.5.2** Implementar o header fixo com logo (quadrado com gradiente + "Finanpy").
  - [X] **1.5.3** Exibir "Entrar" (`btn-ghost`) e "Cadastre-se" (`btn-primary`) para visitantes; "Ir para o dashboard" para usuários logados.
  - [X] **1.5.4** Incluir `components/messages.html` abaixo do header.
  - [X] **1.5.5** Definir `{% block content %}` e um footer simples com "© Finanpy" e o ano atual.

- [X] **1.6 Criar o layout da área logada**
  - [X] **1.6.1** Criar `templates/base_app.html` estendendo `base.html`.
  - [X] **1.6.2** Implementar a sidebar desktop (`hidden lg:flex`, `w-64`, fixa) com logo e os links: Dashboard, Transações, Contas, Categorias, Perfil.
  - [X] **1.6.3** Implementar o destaque do item ativo com `nav-link-active` usando `request.resolver_match`.
  - [X] **1.6.4** Implementar o botão "Sair" como `<form method='post' action='{% url 'logout' %}'>` com `csrf_token`.
  - [X] **1.6.5** Implementar a topbar com título da página (`{% block page_title %}`), botão "Nova transação" e nome do usuário.
  - [X] **1.6.6** Implementar o menu mobile (`lg:hidden`) como gaveta abrindo a mesma lista de links.
  - [X] **1.6.7** Incluir `components/messages.html` no topo da área de conteúdo.
  - [X] **1.6.8** Definir o container de conteúdo com `mx-auto w-full max-w-7xl px-4 py-6 md:px-8 md:py-8` e `{% block content %}`.

- [X] **1.7 Validar o design system**
  - [X] **1.7.1** Criar uma página temporária renderizando todos os componentes e conferir visualmente em 360 px, 768 px e 1280 px.
  - [X] **1.7.2** Verificar contraste e foco visível de botões e inputs.
  - [X] **1.7.3** Remover a página temporária após a validação.

---

### Sprint 2 — Site público, cadastro e login

- [X] **2.1 Criar a landing page**
  - [X] **2.1.1** Criar `core/views.py` com `LandingView(TemplateView)` usando `template_name = 'landing.html'`.
  - [X] **2.1.2** Registrar a rota `''` com `name='landing'` em `core/urls.py`.
  - [X] **2.1.3** Criar `templates/landing.html` estendendo `base_public.html`.
  - [X] **2.1.4** Implementar o hero: título com gradiente de texto ("Suas finanças, finalmente sob controle"), subtítulo e botões "Cadastre-se grátis" e "Entrar".
  - [X] **2.1.5** Aplicar o brilho radial de fundo no hero.
  - [X] **2.1.6** Implementar a seção de recursos em grid de 3 cards: Contas bancárias, Categorias e Transações, cada um com ícone SVG inline, título e texto.
  - [X] **2.1.7** Implementar uma seção de chamada final com o botão "Criar minha conta".
  - [X] **2.1.8** Validar a responsividade da landing.

- [ ] **2.2 Implementar o cadastro**
  - [ ] **2.2.1** Criar `users/forms.py` com `SignUpForm(StyledFormMixin, UserCreationForm)`.
    - `Meta.model = User` e `Meta.fields = ('first_name', 'email')`.
    - Labels em português: "Nome" e "Email"; placeholders adequados.
  - [ ] **2.2.2** Garantir a mensagem de email duplicado: "Já existe um usuário com este email." (via `error_messages` do campo `email` no model ou validação `clean_email`).
  - [ ] **2.2.3** Criar `SignUpView(CreateView)` em `users/views.py` com `form_class = SignUpForm` e `template_name = 'users/signup.html'`.
  - [ ] **2.2.4** Em `form_valid`, salvar o usuário, chamar `login(self.request, user)` e redirecionar para `dashboard`.
  - [ ] **2.2.5** Em `form_valid`, adicionar a mensagem "Conta criada com sucesso. Bem-vindo(a) ao Finanpy!".
  - [ ] **2.2.6** Em `dispatch`, redirecionar usuários já autenticados para o dashboard.
  - [ ] **2.2.7** Criar `templates/users/signup.html` estendendo `base_public.html`, com card centralizado (`max-w-md`), título, formulário e link "Já tem conta? Entrar".

- [ ] **2.3 Implementar o login por email**
  - [ ] **2.3.1** Criar `EmailAuthenticationForm(StyledFormMixin, AuthenticationForm)` em `users/forms.py`.
    - Alterar o label do campo `username` para "Email" e o widget para `EmailInput` com `autofocus`.
    - Alterar o label de `password` para "Senha".
    - Sobrescrever `error_messages['invalid_login']` com "Email ou senha inválidos."
  - [ ] **2.3.2** Criar `EmailLoginView(LoginView)` com `form_class = EmailAuthenticationForm`, `template_name = 'users/login.html'` e `redirect_authenticated_user = True`.
  - [ ] **2.3.3** Criar `templates/users/login.html` no mesmo padrão visual do cadastro, com link "Ainda não tem conta? Cadastre-se".

- [ ] **2.4 Implementar o logout**
  - [ ] **2.4.1** Usar `LogoutView` nativa na rota `logout/`.
  - [ ] **2.4.2** Confirmar o redirecionamento para `landing` via `LOGOUT_REDIRECT_URL`.

- [ ] **2.5 Configurar as rotas de autenticação**
  - [ ] **2.5.1** Criar `users/urls.py` com as rotas `signup/` (`signup`), `login/` (`login`) e `logout/` (`logout`).
  - [ ] **2.5.2** Incluir `users.urls` em `core/urls.py`.

- [ ] **2.6 Criar o dashboard provisório**
  - [ ] **2.6.1** Criar `DashboardView(LoginRequiredMixin, TemplateView)` em `core/views.py` com `template_name = 'dashboard.html'`.
  - [ ] **2.6.2** Registrar a rota `dashboard/` com `name='dashboard'`.
  - [ ] **2.6.3** Criar `templates/dashboard.html` estendendo `base_app.html` com uma saudação ("Olá, {{ user.first_name }}").

- [ ] **2.7 Configurar o admin de usuários**
  - [ ] **2.7.1** Registrar `User` em `users/admin.py` com uma classe baseada em `UserAdmin`.
  - [ ] **2.7.2** Ajustar `ordering = ('email',)`, `list_display = ('email', 'first_name', 'is_staff', 'is_active')` e `search_fields = ('email', 'first_name')`.
  - [ ] **2.7.3** Reescrever `fieldsets` e `add_fieldsets` removendo `username`.

- [ ] **2.8 Validar manualmente o fluxo**
  - [ ] **2.8.1** Cadastrar um usuário novo e confirmar o redirecionamento ao dashboard.
  - [ ] **2.8.2** Tentar cadastrar o mesmo email e confirmar a mensagem de erro.
  - [ ] **2.8.3** Fazer logout, login com credenciais erradas e corretas.
  - [ ] **2.8.4** Acessar `/dashboard/` deslogado e confirmar o redirecionamento ao login.

---

### Sprint 3 — Perfis

- [ ] **3.1 Criar o model `Profile`**
  - [ ] **3.1.1** Criar `Profile` em `profiles/models.py`:
    - `user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='profile', verbose_name='usuário')`.
    - `full_name = models.CharField('nome completo', max_length=150, blank=True)`.
    - `phone = models.CharField('telefone', max_length=20, blank=True)`.
    - `created_at` e `updated_at`.
  - [ ] **3.1.2** Definir `Meta` com `verbose_name = 'perfil'` e `verbose_name_plural = 'perfis'`.
  - [ ] **3.1.3** Implementar `__str__` retornando `full_name` ou o email do usuário.
  - [ ] **3.1.4** Gerar e aplicar as migrações.

- [ ] **3.2 Criar o signal de criação automática**
  - [ ] **3.2.1** Criar `profiles/signals.py` com um receiver `post_save` para `settings.AUTH_USER_MODEL`.
  - [ ] **3.2.2** Quando `created=True`, criar o `Profile` preenchendo `full_name` com `user.get_full_name()`.
  - [ ] **3.2.3** Importar os signals no método `ready()` de `ProfilesConfig` em `profiles/apps.py`.
  - [ ] **3.2.4** Criar perfis para usuários já existentes (ex.: o superusuário) via shell.

- [ ] **3.3 Criar a edição de perfil**
  - [ ] **3.3.1** Criar `ProfileForm(StyledFormMixin, forms.ModelForm)` em `profiles/forms.py` com os campos `full_name` e `phone`.
  - [ ] **3.3.2** Criar `ProfileUpdateView(LoginRequiredMixin, SuccessMessageMixin, UpdateView)` com `get_object()` retornando `self.request.user.profile`.
  - [ ] **3.3.3** Definir `success_url = reverse_lazy('profiles:update')` e `success_message = 'Perfil atualizado com sucesso.'`.
  - [ ] **3.3.4** Criar `profiles/urls.py` com `app_name = 'profiles'` e a rota `''` (`update`); incluir em `core/urls.py` como `profile/`.
  - [ ] **3.3.5** Criar `templates/profiles/profile_form.html` estendendo `base_app.html`, exibindo o email como campo somente leitura acima do formulário.

- [ ] **3.4 Configurar o admin de perfis**
  - [ ] **3.4.1** Registrar `Profile` com `list_display = ('user', 'full_name', 'phone', 'created_at')` e `search_fields = ('full_name', 'user__email')`.

- [ ] **3.5 Validar**
  - [ ] **3.5.1** Cadastrar um usuário e confirmar no admin a criação do perfil.
  - [ ] **3.5.2** Editar o perfil e confirmar a mensagem de sucesso.

---

### Sprint 4 — Contas bancárias

- [ ] **4.1 Criar o model `Account`**
  - [ ] **4.1.1** Criar `AccountType(models.TextChoices)` com `CHECKING = 'checking', 'Conta corrente'`, `SAVINGS = 'savings', 'Poupança'`, `WALLET = 'wallet', 'Carteira'`, `INVESTMENT = 'investment', 'Investimento'`.
  - [ ] **4.1.2** Criar `Account` com os campos:
    - `user` (FK para `AUTH_USER_MODEL`, `CASCADE`, `related_name='accounts'`).
    - `name = models.CharField('nome', max_length=100)`.
    - `bank_name = models.CharField('banco', max_length=100, blank=True)`.
    - `account_type = models.CharField('tipo', max_length=20, choices=AccountType.choices, default=AccountType.CHECKING)`.
    - `initial_balance = models.DecimalField('saldo inicial', max_digits=12, decimal_places=2, default=0)`.
    - `is_active = models.BooleanField('ativa', default=True)`.
    - `created_at` e `updated_at`.
  - [ ] **4.1.3** Definir `Meta` com `ordering = ['name']`, `verbose_name = 'conta'` e `verbose_name_plural = 'contas'`.
  - [ ] **4.1.4** Implementar `__str__` retornando o nome.
  - [ ] **4.1.5** Gerar e aplicar as migrações.

- [ ] **4.2 Criar o formulário de conta**
  - [ ] **4.2.1** Criar `AccountForm(StyledFormMixin, forms.ModelForm)` com os campos `name`, `bank_name`, `account_type`, `initial_balance` e `is_active`.
  - [ ] **4.2.2** Definir placeholders: "Ex.: Nubank principal", "Ex.: Nubank", "0,00".
  - [ ] **4.2.3** Configurar `initial_balance` com `localize=True` para aceitar vírgula decimal.

- [ ] **4.3 Criar o mixin de isolamento por usuário**
  - [ ] **4.3.1** Em `accounts/views.py`, criar `UserAccountQuerysetMixin` com `get_queryset()` retornando `Account.objects.filter(user=self.request.user)`.

- [ ] **4.4 Implementar a listagem**
  - [ ] **4.4.1** Criar `AccountListView(LoginRequiredMixin, UserAccountQuerysetMixin, ListView)`.
  - [ ] **4.4.2** Criar `templates/accounts/account_list.html` com `page_header` ("Contas bancárias", botão "Nova conta").
  - [ ] **4.4.3** Exibir as contas em grid de cards (`grid-cols-1 sm:grid-cols-2 xl:grid-cols-3`) com nome, banco, badge do tipo e saldo (provisoriamente o saldo inicial).
  - [ ] **4.4.4** Exibir ações "Editar" (`btn-ghost btn-sm`) e "Excluir" (`btn-danger btn-sm`) em cada card.
  - [ ] **4.4.5** Exibir `empty_state` quando não houver contas.

- [ ] **4.5 Implementar a criação**
  - [ ] **4.5.1** Criar `AccountCreateView(LoginRequiredMixin, SuccessMessageMixin, CreateView)`.
  - [ ] **4.5.2** Em `form_valid`, definir `form.instance.user = self.request.user`.
  - [ ] **4.5.3** Definir `success_url = reverse_lazy('accounts:list')` e `success_message = 'Conta criada com sucesso.'`.
  - [ ] **4.5.4** Criar `templates/accounts/account_form.html` reutilizável para criação e edição (título muda conforme `object`).

- [ ] **4.6 Implementar a edição**
  - [ ] **4.6.1** Criar `AccountUpdateView(LoginRequiredMixin, UserAccountQuerysetMixin, SuccessMessageMixin, UpdateView)` com mensagem "Conta atualizada com sucesso."

- [ ] **4.7 Implementar a exclusão**
  - [ ] **4.7.1** Criar `AccountDeleteView(LoginRequiredMixin, UserAccountQuerysetMixin, DeleteView)`.
  - [ ] **4.7.2** Em `form_valid`, envolver a exclusão em `try/except ProtectedError`, exibindo `messages.error` com "Esta conta possui transações e não pode ser excluída." e redirecionando para a listagem.
  - [ ] **4.7.3** Em caso de sucesso, exibir "Conta excluída com sucesso."
  - [ ] **4.7.4** Criar `templates/accounts/account_confirm_delete.html` com card de confirmação, nome da conta e botões "Cancelar" e "Excluir".

- [ ] **4.8 Configurar rotas e admin**
  - [ ] **4.8.1** Criar `accounts/urls.py` com `app_name = 'accounts'` e as rotas `list`, `create`, `update`, `delete`.
  - [ ] **4.8.2** Incluir em `core/urls.py` com o prefixo `accounts/`.
  - [ ] **4.8.3** Registrar `Account` no admin com `list_display`, `list_filter = ('account_type', 'is_active')` e `search_fields`.

- [ ] **4.9 Validar**
  - [ ] **4.9.1** Criar, editar e excluir contas.
  - [ ] **4.9.2** Com dois usuários, tentar acessar `/accounts/<pk>/edit/` de outro usuário e confirmar 404.

---

### Sprint 5 — Categorias

- [ ] **5.1 Criar o model `Category`**
  - [ ] **5.1.1** Criar `CategoryType(models.TextChoices)` com `INCOME = 'income', 'Entrada'` e `EXPENSE = 'expense', 'Saída'`.
  - [ ] **5.1.2** Criar `Category` com os campos:
    - `user` (FK, `CASCADE`, `related_name='categories'`).
    - `name = models.CharField('nome', max_length=100)`.
    - `category_type = models.CharField('tipo', max_length=10, choices=CategoryType.choices)`.
    - `color = models.CharField('cor', max_length=7, default='#8b5cf6')`.
    - `created_at` e `updated_at`.
  - [ ] **5.1.3** Adicionar `UniqueConstraint(fields=['user', 'name', 'category_type'], name='unique_category_per_user_type')`.
  - [ ] **5.1.4** Definir `Meta` com `ordering = ['name']`, `verbose_name = 'categoria'` e `verbose_name_plural = 'categorias'`.
  - [ ] **5.1.5** Gerar e aplicar as migrações.

- [ ] **5.2 Criar o formulário de categoria**
  - [ ] **5.2.1** Criar `CategoryForm(StyledFormMixin, forms.ModelForm)` com `name`, `category_type` e `color`.
  - [ ] **5.2.2** Configurar o widget de `color` como `TextInput(attrs={'type': 'color'})`.
  - [ ] **5.2.3** Receber `user` no `__init__` e validar em `clean()` a unicidade de nome + tipo para o usuário, com a mensagem "Você já possui uma categoria com este nome e tipo." (a `UniqueConstraint` não é validada pelo form porque `user` não é campo do formulário).

- [ ] **5.3 Implementar as views**
  - [ ] **5.3.1** Criar `UserCategoryQuerysetMixin` filtrando por `request.user`.
  - [ ] **5.3.2** Criar `CategoryListView` e o template com duas seções ("Entradas" e "Saídas") ou uma tabela com badge de tipo e bolinha de cor.
  - [ ] **5.3.3** Criar `CategoryCreateView` definindo `form.instance.user` e passando `user` ao form via `get_form_kwargs`.
  - [ ] **5.3.4** Criar `CategoryUpdateView` passando `user` ao form via `get_form_kwargs`.
  - [ ] **5.3.5** Criar `CategoryDeleteView` com tratamento de `ProtectedError` e a mensagem "Esta categoria possui transações e não pode ser excluída."
  - [ ] **5.3.6** Adicionar mensagens de sucesso em criação, edição e exclusão.

- [ ] **5.4 Criar os templates**
  - [ ] **5.4.1** Criar `templates/categories/category_list.html` com `page_header` e `empty_state`.
  - [ ] **5.4.2** Criar `templates/categories/category_form.html`.
  - [ ] **5.4.3** Criar `templates/categories/category_confirm_delete.html`.

- [ ] **5.5 Configurar rotas e admin**
  - [ ] **5.5.1** Criar `categories/urls.py` com `app_name = 'categories'` e incluir em `core/urls.py` com o prefixo `categories/`.
  - [ ] **5.5.2** Registrar `Category` no admin com `list_filter = ('category_type',)`.

- [ ] **5.6 Validar**
  - [ ] **5.6.1** Criar categorias de entrada e saída e tentar duplicar nome + tipo.
  - [ ] **5.6.2** Confirmar o isolamento entre usuários.

---

### Sprint 6 — Transações

- [ ] **6.1 Criar o model `Transaction`**
  - [ ] **6.1.1** Criar `TransactionType(models.TextChoices)` com `INCOME = 'income', 'Entrada'` e `EXPENSE = 'expense', 'Saída'`.
  - [ ] **6.1.2** Criar `Transaction` com os campos:
    - `user` (FK, `CASCADE`, `related_name='transactions'`).
    - `account` (FK para `accounts.Account`, `PROTECT`, `related_name='transactions'`, `verbose_name='conta'`).
    - `category` (FK para `categories.Category`, `PROTECT`, `related_name='transactions'`, `verbose_name='categoria'`).
    - `transaction_type = models.CharField('tipo', max_length=10, choices=TransactionType.choices)`.
    - `amount = models.DecimalField('valor', max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])`.
    - `transaction_date = models.DateField('data', default=timezone.localdate)`.
    - `description = models.CharField('descrição', max_length=255)`.
    - `created_at` e `updated_at`.
  - [ ] **6.1.3** Definir `Meta` com `ordering = ['-transaction_date', '-created_at']`, `verbose_name = 'transação'` e `verbose_name_plural = 'transações'`.
  - [ ] **6.1.4** Gerar e aplicar as migrações.

- [ ] **6.2 Implementar o saldo calculado da conta**
  - [ ] **6.2.1** Adicionar a property `current_balance` em `Account`, agregando com `Sum` e `filter=Q(transaction_type='income')` e `Q(transaction_type='expense')`.
  - [ ] **6.2.2** Tratar agregações nulas com `Coalesce(..., Decimal('0'))` ou `or Decimal('0')`.
  - [ ] **6.2.3** Retornar `initial_balance + incomes - expenses`.
  - [ ] **6.2.4** Atualizar `account_list.html` para exibir `current_balance` formatado.

- [ ] **6.3 Criar o formulário de transação**
  - [ ] **6.3.1** Criar `TransactionForm(StyledFormMixin, forms.ModelForm)` com `transaction_type`, `amount`, `transaction_date`, `description`, `account` e `category`.
  - [ ] **6.3.2** Receber `user` no `__init__` e restringir os querysets:
    - `account` → `Account.objects.filter(user=user, is_active=True)`.
    - `category` → `Category.objects.filter(user=user)`.
  - [ ] **6.3.3** Configurar `transaction_date` com `DateInput(attrs={'type': 'date'}, format='%Y-%m-%d')`.
  - [ ] **6.3.4** Configurar `amount` com `localize=True` e placeholder "0,00".
  - [ ] **6.3.5** Validar em `clean()` que `category.category_type == transaction_type`, com a mensagem "A categoria deve ser do mesmo tipo da transação." no campo `category`.
  - [ ] **6.3.6** Definir a mensagem do validador de valor mínimo: "Informe um valor maior que zero."
  - [ ] **6.3.7** Exibir as categorias no select agrupadas ou com o tipo no texto (ex.: "Salário (Entrada)").

- [ ] **6.4 Implementar a criação e edição**
  - [ ] **6.4.1** Criar `UserTransactionQuerysetMixin` com `select_related('account', 'category')` e filtro por usuário.
  - [ ] **6.4.2** Criar `TransactionCreateView` com `get_form_kwargs` passando `user`, `form_valid` definindo `form.instance.user` e mensagem "Transação registrada com sucesso."
  - [ ] **6.4.3** No `get_context_data` da criação, informar se o usuário possui contas e categorias; caso não possua, o template exibe `empty_state` com links para cadastrá-las no lugar do formulário.
  - [ ] **6.4.4** Criar `TransactionUpdateView` com mensagem "Transação atualizada com sucesso."
  - [ ] **6.4.5** Criar `templates/transactions/transaction_form.html` com o layout de formulário em grid.

- [ ] **6.5 Implementar a listagem**
  - [ ] **6.5.1** Criar `TransactionListView` com `paginate_by = 20`.
  - [ ] **6.5.2** Em `get_queryset`, aplicar filtros opcionais da querystring: `start_date`, `end_date`, `transaction_type`, `account`, `category`.
  - [ ] **6.5.3** Validar os parâmetros de filtro de forma simples (ignorar valores inválidos) usando um `forms.Form` de filtro (`TransactionFilterForm`) com os querysets restritos ao usuário.
  - [ ] **6.5.4** Em `get_context_data`, enviar o form de filtro e os totais de entradas e saídas do queryset filtrado (`aggregate`).
  - [ ] **6.5.5** Criar `templates/transactions/transaction_list.html`:
    - `page_header` com botão "Nova transação".
    - Card de filtros em grid com botões "Filtrar" e "Limpar".
    - Resumo com total de entradas, saídas e saldo do período.
    - Tabela com data, descrição, categoria (bolinha de cor + nome), conta, badge do tipo, valor colorido e ações.
    - `pagination` preservando os filtros.
    - `empty_state` quando não houver resultados.
  - [ ] **6.5.6** Em mobile, garantir rolagem horizontal da tabela via `table-wrapper`.

- [ ] **6.6 Implementar a exclusão**
  - [ ] **6.6.1** Criar `TransactionDeleteView` com mensagem "Transação excluída com sucesso."
  - [ ] **6.6.2** Criar `templates/transactions/transaction_confirm_delete.html` exibindo descrição, data e valor.

- [ ] **6.7 Configurar rotas e admin**
  - [ ] **6.7.1** Criar `transactions/urls.py` com `app_name = 'transactions'` e incluir em `core/urls.py` com o prefixo `transactions/`.
  - [ ] **6.7.2** Registrar `Transaction` no admin com `list_display`, `list_filter = ('transaction_type', 'transaction_date')`, `search_fields = ('description',)` e `date_hierarchy = 'transaction_date'`.

- [ ] **6.8 Validar**
  - [ ] **6.8.1** Registrar entradas e saídas e conferir o saldo das contas.
  - [ ] **6.8.2** Tentar usar categoria de tipo diferente e valor zero.
  - [ ] **6.8.3** Tentar excluir conta e categoria com transações e confirmar o bloqueio.
  - [ ] **6.8.4** Testar todos os filtros e a paginação com filtros ativos.
  - [ ] **6.8.5** Confirmar o isolamento entre usuários.

---

### Sprint 7 — Dashboard

- [ ] **7.1 Implementar os dados do dashboard**
  - [ ] **7.1.1** Em `DashboardView.get_context_data`, obter as contas do usuário e calcular o saldo total somando `current_balance`.
  - [ ] **7.1.2** Calcular o primeiro e o último dia do mês atual com `timezone.localdate()`.
  - [ ] **7.1.3** Calcular as entradas do mês com `aggregate(Sum('amount'))` filtrando `transaction_type='income'` e o intervalo de datas.
  - [ ] **7.1.4** Calcular as saídas do mês da mesma forma com `transaction_type='expense'`.
  - [ ] **7.1.5** Calcular o resultado do mês (entradas − saídas).
  - [ ] **7.1.6** Obter as 5 últimas transações com `select_related('account', 'category')`.
  - [ ] **7.1.7** Enviar ao contexto o nome do mês atual em português (ex.: "dezembro de 2026") com o filtro `date:'F \d\e Y'`.

- [ ] **7.2 Montar o template do dashboard**
  - [ ] **7.2.1** Implementar a saudação e o subtítulo com o mês de referência.
  - [ ] **7.2.2** Implementar o grid de 4 cards de resumo: Saldo total (`card-highlight`), Entradas do mês, Saídas do mês e Resultado do mês.
  - [ ] **7.2.3** Colorir o resultado do mês com `amount-income` ou `amount-expense` conforme o sinal.
  - [ ] **7.2.4** Implementar o card "Últimas transações" (`lg:col-span-2`) com lista compacta e link "Ver todas".
  - [ ] **7.2.5** Implementar o card "Minhas contas" com nome, tipo e saldo de cada conta.
  - [ ] **7.2.6** Implementar a linha de atalhos: "Nova transação" (`btn-primary`), "Nova conta" e "Nova categoria" (`btn-secondary`).

- [ ] **7.3 Implementar os estados vazios**
  - [ ] **7.3.1** Sem contas: `empty_state` "Comece cadastrando sua primeira conta".
  - [ ] **7.3.2** Com contas e sem categorias: `empty_state` "Crie categorias para organizar suas transações".
  - [ ] **7.3.3** Com contas e categorias, sem transações: `empty_state` "Registre sua primeira transação".

- [ ] **7.4 Validar**
  - [ ] **7.4.1** Conferir os valores do dashboard contra a listagem de transações filtrada pelo mês.
  - [ ] **7.4.2** Conferir o dashboard de um usuário novo (estados vazios).
  - [ ] **7.4.3** Conferir a responsividade em 360 px, 768 px e 1280 px.

---

### Sprint 8 — Polimento, consistência e revisão

- [ ] **8.1 Revisão visual**
  - [ ] **8.1.1** Percorrer todas as telas e confirmar o uso exclusivo das classes do design system.
  - [ ] **8.1.2** Padronizar `page_header` em todas as páginas da área logada.
  - [ ] **8.1.3** Padronizar a ordem e o alinhamento dos botões de formulário.
  - [ ] **8.1.4** Revisar estados de hover e foco em links, botões e linhas de tabela.
  - [ ] **8.1.5** Revisar o menu mobile em todas as páginas.

- [ ] **8.2 Revisão de textos**
  - [ ] **8.2.1** Conferir que todos os textos visíveis estão em português brasileiro.
  - [ ] **8.2.2** Conferir labels, placeholders, mensagens de sucesso/erro e `verbose_name` das models.
  - [ ] **8.2.3** Conferir os `<title>` de todas as páginas.

- [ ] **8.3 Revisão de formatação**
  - [ ] **8.3.1** Conferir todos os valores monetários no formato `R$ 1.234,56`.
  - [ ] **8.3.2** Conferir todas as datas no formato `dd/mm/aaaa`.
  - [ ] **8.3.3** Conferir a entrada de valores com vírgula nos formulários.

- [ ] **8.4 Revisão de código**
  - [ ] **8.4.1** Rodar um linter (ex.: `flake8` ou `ruff`) e corrigir avisos de PEP 8.
  - [ ] **8.4.2** Padronizar aspas simples em Python e templates.
  - [ ] **8.4.3** Remover imports, arquivos e código não utilizados.
  - [ ] **8.4.4** Confirmar que todas as models possuem `created_at` e `updated_at`.
  - [ ] **8.4.5** Confirmar que todas as views da área logada usam `LoginRequiredMixin` e filtram por usuário.
  - [ ] **8.4.6** Confirmar que os signals estão apenas em `signals.py` das apps correspondentes.

- [ ] **8.5 Revisão de performance**
  - [ ] **8.5.1** Verificar consultas N+1 nas listagens e no dashboard (ex.: com `django.db.connection.queries` no shell) e aplicar `select_related` onde faltar.
  - [ ] **8.5.2** Avaliar o cálculo de `current_balance` na listagem de contas; se necessário, substituir por `annotate` no queryset.

- [ ] **8.6 Roteiro de teste manual completo**
  - [ ] **8.6.1** Executar o fluxo completo: cadastro → conta → categorias → transações → dashboard → filtros → edição → exclusão → logout.
  - [ ] **8.6.2** Registrar e corrigir os problemas encontrados.

---

### Sprint 9 — Testes automatizados

- [ ] **9.1 Preparar a estrutura de testes**
  - [ ] **9.1.1** Definir o uso do runner nativo (`python manage.py test`).
  - [ ] **9.1.2** Instalar `coverage` e adicionar ao `requirements.txt`.

- [ ] **9.2 Testes da app `users`**
  - [ ] **9.2.1** Testar `create_user` com email normalizado e senha com hash.
  - [ ] **9.2.2** Testar `create_user` sem email levantando `ValueError`.
  - [ ] **9.2.3** Testar `create_superuser` com `is_staff` e `is_superuser`.
  - [ ] **9.2.4** Testar o cadastro com sucesso (login automático e redirecionamento ao dashboard).
  - [ ] **9.2.5** Testar o cadastro com email duplicado.
  - [ ] **9.2.6** Testar o login com email válido e inválido.
  - [ ] **9.2.7** Testar o logout via POST.
  - [ ] **9.2.8** Testar o redirecionamento de usuário logado ao acessar login e cadastro.

- [ ] **9.3 Testes da app `profiles`**
  - [ ] **9.3.1** Testar a criação automática do perfil via signal.
  - [ ] **9.3.2** Testar a edição do perfil.

- [ ] **9.4 Testes da app `accounts`**
  - [ ] **9.4.1** Testar `current_balance` sem transações, com entradas e com saídas.
  - [ ] **9.4.2** Testar o CRUD pelas views.
  - [ ] **9.4.3** Testar 404 ao acessar conta de outro usuário.
  - [ ] **9.4.4** Testar o bloqueio de exclusão de conta com transações.

- [ ] **9.5 Testes da app `categories`**
  - [ ] **9.5.1** Testar a validação de unicidade de nome + tipo por usuário.
  - [ ] **9.5.2** Testar o CRUD e o isolamento entre usuários.
  - [ ] **9.5.3** Testar o bloqueio de exclusão de categoria com transações.

- [ ] **9.6 Testes da app `transactions`**
  - [ ] **9.6.1** Testar a validação de valor maior que zero.
  - [ ] **9.6.2** Testar a validação de tipo da categoria igual ao tipo da transação.
  - [ ] **9.6.3** Testar que o form só lista contas e categorias do usuário.
  - [ ] **9.6.4** Testar cada filtro da listagem e a paginação.
  - [ ] **9.6.5** Testar o CRUD e o isolamento entre usuários.

- [ ] **9.7 Testes do `core`**
  - [ ] **9.7.1** Testar o acesso público à landing page.
  - [ ] **9.7.2** Testar o redirecionamento do dashboard para o login quando deslogado.
  - [ ] **9.7.3** Testar os valores de saldo total, entradas, saídas e resultado do mês.

- [ ] **9.8 Medir a cobertura**
  - [ ] **9.8.1** Rodar `coverage run manage.py test` e `coverage report`.
  - [ ] **9.8.2** Atingir cobertura mínima de 80% em models, forms e views.

---

### Sprint 10 — Docker

- [ ] **10.1 Preparar as configurações por ambiente**
  - [ ] **10.1.1** Ler `SECRET_KEY`, `DEBUG` e `ALLOWED_HOSTS` de variáveis de ambiente com `os.environ.get`, mantendo valores padrão para desenvolvimento.
  - [ ] **10.1.2** Definir `STATIC_ROOT = BASE_DIR / 'staticfiles'`.
  - [ ] **10.1.3** Criar `.env.example` com as variáveis necessárias.

- [ ] **10.2 Criar o Dockerfile**
  - [ ] **10.2.1** Criar um estágio Node para compilar o Tailwind (`npm ci` + `npm run build`).
  - [ ] **10.2.2** Criar o estágio Python (`python:3.12-slim`) instalando o `requirements.txt`.
  - [ ] **10.2.3** Copiar o código e o `output.css` gerado no estágio Node.
  - [ ] **10.2.4** Executar `collectstatic --noinput`.
  - [ ] **10.2.5** Definir o comando de inicialização com `gunicorn core.wsgi:application` (adicionar `gunicorn` ao `requirements.txt`).

- [ ] **10.3 Criar o docker-compose**
  - [ ] **10.3.1** Criar `docker-compose.yml` com o serviço `web`, porta `8000:8000` e `env_file`.
  - [ ] **10.3.2** Montar um volume para persistir o arquivo SQLite.
  - [ ] **10.3.3** Executar `migrate` na inicialização do container.

- [ ] **10.4 Criar o `.dockerignore`**
  - [ ] **10.4.1** Ignorar `.venv/`, `node_modules/`, `__pycache__/`, `db.sqlite3`, `.git/` e `.env`.

- [ ] **10.5 Validar e documentar**
  - [ ] **10.5.1** Executar `docker compose up --build` e validar o fluxo completo no container.
  - [ ] **10.5.2** Atualizar o `README.md` com as instruções de execução via Docker.

---

**Resumo das sprints**

| Sprint | Tema | Entrega principal |
|---|---|---|
| 0 | Setup | Projeto, apps, User customizado e Tailwind configurados |
| 1 | Design system | Componentes CSS, layouts público e logado |
| 2 | Site público e autenticação | Landing, cadastro, login e logout por email |
| 3 | Perfis | Perfil automático via signal e edição |
| 4 | Contas bancárias | CRUD de contas |
| 5 | Categorias | CRUD de categorias |
| 6 | Transações | CRUD, filtros e saldos calculados |
| 7 | Dashboard | Resumo financeiro e estados vazios |
| 8 | Polimento | Revisão visual, textos, código e performance |
| 9 | Testes | Testes automatizados e cobertura |
| 10 | Docker | Containerização do projeto |
