# Instalação

Requer Python 3.12 ou superior e Node.js com npm. Execute os comandos na raiz do projeto, no PowerShell.

## Preparar o ambiente

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm install
npm run build
```

No Linux ou macOS, ative o ambiente com `source .venv/bin/activate`.

## Rodar o projeto

```powershell
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Acesse o admin em <http://127.0.0.1:8000/admin/> com o email e a senha do superusuário criado.

Ao alterar templates ou estilos, execute `npm run dev` em outro terminal para recompilar o CSS automaticamente.

Para verificar a configuração do projeto, use `python manage.py check`.
