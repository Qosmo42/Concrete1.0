# Estrutura do projeto

```
finanpy
├── .claude/agents/      # agentes de IA
├── accounts/            # contas bancárias
├── categories/          # categorias de transações
├── core/                # configurações globais (settings, urls, asgi, wsgi), landing page e mixin de formulários
├── docs/                # documentação
├── profiles/            # perfis de usuários
├── static/css/          # input.css (fonte do Tailwind) e output.css (gerado)
├── templates/           # template base, layouts, páginas e componentes reutilizáveis
├── transactions/        # transações de entrada e saída
├── users/               # usuários
├── CLAUDE.md            # instruções para o Claude Code
├── db.sqlite3           # banco de dados local
├── manage.py            # comandos do Django
├── package.json         # dependências e scripts do Tailwind
├── PRD.md               # requisitos e planejamento
├── README.md            # como instalar e rodar
└── requirements.txt     # dependências Python
```

## Apps

Cada domínio fica em sua própria app, na raiz do projeto. Todas têm a estrutura padrão do Django: `admin.py`, `apps.py`, `models.py`, `tests.py`, `views.py` e `migrations/`.

O `verbose_name` de cada app, definido em `apps.py`, é o nome exibido no Django Admin:

| App | `verbose_name` |
|---|---|
| `users` | Usuários |
| `profiles` | Perfis |
| `accounts` | Contas |
| `categories` | Categorias |
| `transactions` | Transações |

> `accounts` trata de contas bancárias. Usuários ficam em `users`.

## Usuário

`users.User` herda de `AbstractUser`, não tem `username` e usa o `email`, que é único, como identificador de login. A criação de usuários fica no `UserManager`, em `users/managers.py`.

## Formulários

`StyledFormMixin`, em `core/forms.py`, aplica aos campos as classes do design system e destaca os que têm erro. Deve vir antes da classe de form na herança:

```python
class AccountForm(StyledFormMixin, forms.ModelForm):
```

Defina os widgets na declaração do form ou em `Meta.widgets`. Um widget trocado depois do `super().__init__()` não recebe as classes.

## Templates

`templates/base.html` é a base de todas as páginas, com os blocos `title`, `body` e `extra_js`. Sempre preencha `title`: o título da aba é formado por ele e por ` | Finanpy`.

`templates/base_public.html` é o layout do site público: header fixo, mensagens, bloco `content` e footer. O `content` ocupa a largura total, então cada página define o próprio container (`mx-auto max-w-6xl px-4 md:px-8`) e o espaçamento vertical. O layout usa as rotas `landing`, `login`, `signup` e `dashboard` (veja [Rotas](#rotas)).

`templates/base_app.html` é o layout da área logada: sidebar (no mobile, uma gaveta), topbar, mensagens e bloco `content`, já dentro do container. Ao usá-lo:

- preencha `page_title`, o título da topbar. Ele não é um `h1`: o da página vem de `page_header.html`;
- defina `app_name` no `urls.py` de `accounts`, `categories`, `transactions` e `profiles`, com o nome da app. É ele que destaca o item ativo do menu;
- os links usam as rotas `dashboard`, `logout`, `transactions:list`, `transactions:create`, `accounts:list`, `categories:list` e `profiles:update`. Enquanto uma delas não existir, renderizar o layout gera `NoReverseMatch`. Hoje só `dashboard` existe, como rota provisória.

Os componentes ficam em `templates/components/` e são usados com `{% include %}`:

| Componente | Variáveis |
|---|---|
| `messages.html` | `messages`, fornecida pelo Django |
| `form_field.html` | `field` |
| `page_header.html` | `title`; opcionais: `subtitle`, `action_url` e `action_label` |
| `empty_state.html` | `title`; opcionais: `text`, `action_url` e `action_label` |
| `nav_links.html` | nenhuma; menu de `base_app.html`, exige `request` no contexto |
| `pagination.html` | `page_obj`; preserva os filtros da URL e exige `request` no contexto |

O botão de ação só aparece com `action_url` e `action_label` juntos.

## Rotas

As rotas ficam em `core/urls.py`:

| Caminho | Nome | Descrição |
|---|---|---|
| `/` | `landing` | Página inicial pública: `LandingView`, em `core/views.py`, e `templates/landing.html` |
| `/login/`, `/signup/`, `/dashboard/` | `login`, `signup`, `dashboard` | Provisórias: redirecionam para `/` até as telas serem implementadas |
| `/admin/` | `admin:index` | Django Admin |

## Configurações

As configurações ficam em `core/settings.py` e seguem o padrão do Django:

| Configuração | Valor |
|---|---|
| Banco de dados | SQLite (`db.sqlite3`) |
| `LANGUAGE_CODE` | `'pt-br'` |
| `TIME_ZONE` | `'America/Sao_Paulo'` |
| `USE_THOUSAND_SEPARATOR` | `True` |
| `AUTH_USER_MODEL` | `'users.User'` |
| `TEMPLATES['DIRS']` | `templates/`, na raiz |
| `STATICFILES_DIRS` | `static/`, na raiz |
| `LOGIN_URL` | `'login'` |
| `LOGIN_REDIRECT_URL` | `'dashboard'` |
| `LOGOUT_REDIRECT_URL` | `'landing'` |
| `DEBUG` | `True` |

As rotas `login` e `dashboard` ainda são provisórias (veja [Rotas](#rotas)).

Com `DEBUG` ativo e a `SECRET_KEY` fixa no arquivo, essa configuração serve apenas para desenvolvimento local.
