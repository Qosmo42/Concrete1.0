# Guia de Git e colaboração — ParkFlow

Este pacote não afirma que existe repositório remoto, branches, commits, pull requests ou tags. Os estudantes devem executar os comandos e registrar apenas o trabalho que realmente realizaram.

## 1. Criar repositório local

```bash
git init
git add .gitignore README.md requirements.txt src tests docs assets scripts run_parkflow.py pyinstaller.spec build_windows.bat
git commit -m "chore: cria estrutura inicial do ParkFlow"
```

## 2. Branch por funcionalidade

```bash
git switch -c feat/planta-shopping
# alterar código, executar testes e revisar
git diff --check
py -3 -m pytest -q
git add src tests docs
git commit -m "feat: ajusta planta e rede de pedestres"
```

Sugestões de branches: `feat/registro-carro`, `feat/mapa-interativo`, `feat/operador`, `fix/migracao-sqlite`, `docs/requisitos-uml`. São nomes propostos; não foram criados por este pacote.

## 3. Integrar tarefa revisada

```bash
git switch main
git merge --no-ff feat/planta-shopping
```

Quando houver serviço remoto, configure a URL que a própria equipe criar e envie:

```bash
git remote add origin <URL-REAL-DO-REPOSITORIO>
git push -u origin main
```

Abra pull request/merge request quando o provedor oferecer essa opção. Solicite revisão cruzada; integre apenas quando testes e documentação estiverem atualizados.

## 4. Tag de release final

Depois do build e da validação no Windows:

```bash
git tag -a v2.0.0 -m "Versão acadêmica validada"
git push origin v2.0.0
```

Não crie tag até a equipe comprovar a validação. Nunca inclua banco de usuário, logs, `.venv`, `dist` ou credenciais no repositório. O `.gitignore` já exclui esses itens.
