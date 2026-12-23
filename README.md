# Finanpy

Sistema de finanças pessoais feito com Django e TailwindCSS.

Requer Python 3.12 ou superior e Node.js com npm. Execute os comandos na raiz do projeto, no PowerShell.

## Instalar

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm install
npm run build
python manage.py migrate
python manage.py createsuperuser
```

No Linux ou macOS, ative o ambiente com `source .venv/bin/activate`.

## Rodar

Inicie o servidor:

```powershell
python manage.py runserver
```

Ao alterar templates ou estilos, deixe o Tailwind recompilando o CSS em outro terminal:

```powershell
npm run dev
```

Acesse o admin em <http://127.0.0.1:8000/admin/> com o email e a senha do superusuário.

Veja mais na [documentação](docs/README.md) e no [PRD](PRD.md).
