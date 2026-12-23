# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Projeto

Finanpy é um sistema de finanças pessoais em Django full stack (templates renderizados no servidor, SQLite). As Sprints 0 (setup) e 1 (design system e layouts) estão concluídas: existem o `users.User` customizado, os estilos em `static/css/input.css`, o `StyledFormMixin` em `core/forms.py`, `templates/base.html`, `templates/base_public.html`, `templates/base_app.html` e `templates/components/`. Da Sprint 2, existe a landing page (`LandingView` em `core/views.py`, rota `landing`). As demais apps só têm os arquivos gerados pelo `startapp`. As rotas `login`, `signup` e `dashboard` em `core/urls.py` são provisórias: redirecionam para a landing e devem ser substituídas nas tarefas 2.5 e 2.6.

- `PRD.md`: requisitos, arquitetura planejada, design system (seção 9) e tarefas por sprint (seção 13). Antes de implementar algo, leia a seção correspondente: ela já define nomes de classes, campos, rotas e mensagens.
- `docs/`: documenta apenas o que já existe. Ao implementar algo, atualize-a; não documente funcionalidades planejadas.

## Comandos

Execute na raiz, com o ambiente ativado (`.venv\Scripts\Activate.ps1` no PowerShell).

```powershell
python -m pip install -r requirements.txt
python manage.py runserver
python manage.py check
python manage.py makemigrations
python manage.py migrate

npm install
npm run dev      # recompila o CSS ao alterar templates ou estilos
npm run build    # gera static/css/output.css

python manage.py test                                        # todos os testes
python manage.py test accounts                               # uma app
python manage.py test accounts.tests.NomeDaClasse.test_nome  # um teste
```

Ainda não há testes escritos (previstos para a Sprint 9) nem linter configurado.

## Arquitetura

`core` guarda as configurações globais; cada domínio é uma app na raiz. `accounts` são **contas bancárias**; usuários e autenticação ficam em `users`.

Decisões do PRD que atravessam várias apps (só a de usuário e a de URLs de login estão implementadas; as rotas de login são provisórias):

- **Usuário:** `users.User` herda de `AbstractUser`, sem `username` e com login por email. Referencie-o com `settings.AUTH_USER_MODEL`.
- **Perfil:** criado automaticamente por signal em `profiles/signals.py`.
- **Isolamento:** contas, categorias e transações pertencem a um usuário. Views filtram por `request.user` em `get_queryset()`, forms restringem os selects aos registros do usuário e o acesso a registro alheio retorna 404.
- **Saldo:** nunca é armazenado. `Account.current_balance` é calculado como saldo inicial + entradas − saídas.
- **Transações:** `amount` é sempre positivo e `transaction_type` define o sinal. A categoria deve ser do mesmo tipo da transação.
- **Exclusão:** `Transaction` referencia conta e categoria com `PROTECT`; as views tratam `ProtectedError` com mensagem amigável.
- **URLs de login:** defina `LOGIN_URL`, `LOGIN_REDIRECT_URL` e `LOGOUT_REDIRECT_URL`, pois o padrão do Django (`/accounts/login/`) conflita com a app `accounts`.

## Convenções

- Código em inglês; textos da interface e `verbose_name` em português brasileiro.
- PEP 8 e aspas simples sempre que possível, inclusive nos templates.
- Sem over engineering: prefira recursos nativos do Django e Class Based Views, e não adicione bibliotecas ou funcionalidades fora do PRD.
- Toda model tem `created_at` (`auto_now_add=True`) e `updated_at` (`auto_now=True`).
- Choices com `models.TextChoices`: valor em inglês, rótulo em português.
- Dinheiro sempre com `DecimalField(max_digits=12, decimal_places=2)` e `Decimal`, nunca `float`.
- Signals somente no `signals.py` da app correspondente.

## Divergências conhecidas

- **Tailwind:** em `static/css/input.css`, não copie o CSS da seção 9.4 do PRD. As diretivas `@source` de lá varrem o projeto inteiro e não captam os templates das apps, e `@apply` não aceita classes de componentes (ex.: `@apply btn`).
- **Contraste e foco:** por acessibilidade, `input.css` difere da seção 9 do PRD: `btn-primary` com texto preto, ajuda e placeholder em `slate-400`, anel de foco `violet-400` opaco nos campos, inclusive com erro, seta no `form-select` e contorno de erro no `form-checkbox`. Não reverta. O `btn-primary` passa do mínimo de 4,5 por pouco: meça de novo se mudar o gradiente ou a cor do texto. Em legendas, use `text-slate-400`, e não o `text-slate-500` da seção 9.3.
- **Versão do Django:** vale a 6.1.4 de `requirements.txt`. A seção 8.1 do PRD pede Django 6+, mas a tarefa 0.1.3 ainda cita a 5.2.
- **Templates das apps:** a seção 8.2 do PRD os coloca em `<app>/templates/<app>/`, mas as tarefas da seção 13 usam `templates/<app>/`. Confirme qual usar antes de criar os primeiros.
- **`requirements.txt`** está em UTF-16; preserve ou converta a codificação por inteiro ao editá-lo.
- **Campos de data:** use `DateInput(format='%Y-%m-%d', attrs={'type': 'date'})`. Sem o `format`, como na seção 9.6 do PRD, a data inicial sai como `20/12/2026` e o navegador exibe o campo vazio.
