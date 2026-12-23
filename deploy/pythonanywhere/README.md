# SVT AI v8 sur PythonAnywhere

Ce qui marche tel quel : tout le site, comptes, sécurité (2FA, sessions par appareil, tableau de sécurité),
messages, classes, quiz en direct, appels (signalisation par le serveur, son/vidéo directement entre navigateurs).

## Ce que PythonAnywhere ne fait pas (et comment SVT AI s'adapte)
| Limite | Conséquence | Réglage SVT AI |
|---|---|---|
| Une application WSGI classique ne garde pas de connexions ouvertes longtemps : chaque flux ouvert bloque un « web worker » (peu nombreux, surtout en compte gratuit). | Les flux temps réel (SSE) satureraient le site. | `REALTIME_MODE=poll` : mêmes adresses, le navigateur revient toutes les `REALTIME_POLL_MS` (3 s). Les messages arrivent en ~3 s au lieu d'instantanément. |
| WebSockets : seulement via les « async sites » en **bêta** (commande `pa website create`, pas d'interface Web). | Pas utilisé par SVT AI. | Rien à faire. |
| Pas de serveur TURN. | Appels impossibles sur certains réseaux très fermés. | Ajoutez un TURN externe dans `CALL_ICE_SERVERS` (ex. coturn sur un petit VPS). |
| Comptes gratuits : Internet sortant limité à une liste de sites autorisés. | OpenRouter et Gmail SMTP sont autorisés ; d'autres services peut-être pas. | Vérifiez la liste « allowlist » de PythonAnywhere. |
| Pas de tâches de fond permanentes (compte gratuit). | — | SVT AI n'en a pas besoin : le nettoyage se fait au démarrage. |

## Installation
1. **Consoles → Bash** :
   ```bash
   cd ~ && unzip svt-ai-v8.0.zip && cd svt-ai
   mkvirtualenv --python=python3.12 svt-ai
   pip install -r requirements.txt
   cp deploy/pythonanywhere/env.pythonanywhere.example .env && nano .env    # SECRET_KEY, URL...
   flask --app app create-admin VOTRE_IDENTIFIANT
   flask --app app security-audit
   ```
   `frontend/dist` est déjà compilé dans le zip : pas besoin de Node.
2. **Web → Add a new web app → Manual configuration → Python 3.12**.
   - Virtualenv : `/home/VOUS/.virtualenvs/svt-ai`
   - WSGI file : remplacez son contenu par `deploy/pythonanywhere/wsgi_pythonanywhere.py` (changez `PROJECT`).
   - **Force HTTPS : ON** (indispensable : cookies `__Host-`, caméra/micro, notifications).
   - Static files : URL `/assets/` → `/home/VOUS/svt-ai/frontend/dist/assets` (plus rapide, optionnel).
3. **Reload**. Ouvrez `https://VOUS.pythonanywhere.com`, connectez-vous, activez la 2FA (Paramètres → Sécurité)
   et ouvrez Administration → 🛡️ Sécurité : la configuration doit être verte.

## Mise à jour depuis v7 (données conservées)
Gardez `.env`, `database/` et `uploads/`, remplacez le reste par le contenu du zip, `pip install -r requirements.txt`,
puis **Reload**. Au premier démarrage, la base est copiée et vérifiée dans `database/backups/`, puis migrée (version 10).
Les mots de passe existants continuent de marcher et passent en Argon2id à la connexion suivante.
Chaque personne devra se reconnecter une fois (nouvelles sessions sécurisées).

Sauvegarde manuelle à tout moment : `flask --app app backup-db`.
