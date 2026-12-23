# SVT AI — Deploy online (Darija guide, Windows)

Kolchi wajed f had dossier: `Dockerfile`, `fly.toml` (Fly.io), `docker-compose.yml` + `deploy/Caddyfile` (VPS / Oracle).
Database w uploads kaytsjlo f disque permanent (`/data`), ma kaytmes7och mni t3awd deploy.

> ⚠️ 9bel kolchi: l'API key dyal OpenRouter li kant f `.env` wsslat f zip → **sir l https://openrouter.ai/keys, mse7 l9dima w dir jdida.**
> W dir `SECRET_KEY` jdid (ma t3awdch l9dim).

---

## Option 0 (bla carte bancaire): Hugging Face Spaces — ana li ndeployi

Hugging Face kay3ti serveur fabor (2 CPU, 16 GB RAM) bla carte. Disque dyalo kaytmse7 mni kay3awd ytlanca,
donc l'app katsjel database + uploads f "dataset" **privé** f compte dyalek kol 3 d9aye9, w katrj3hom mni katnod.

**Chno khassek ddir (bla carte):**
1. Compte GitHub (https://github.com/signup) w connecti-h m3a Claude: https://claude.ai/connect-github
2. Compte Hugging Face (https://huggingface.co/join), confirmi l'email.
3. F Hugging Face: Settings → Access Tokens → **Create new token** → type **Write** → copy.
4. Key jdida f https://openrouter.ai/keys (w mse7 l9dima).

**Chno ndir ana:** ncréé repo privé f GitHub dyalek, n7et fih l'code, w GitHub Actions kaydeployi l Hugging Face
automatiquement (w kol mra katbdel l'code). Site ghaykoun: `https://SMIYTEK-svt-ai.hf.space`

**Les secrets** (token HF + key OpenRouter): ya t3tihomli, ya t7ethom nta f GitHub:
repo → Settings → Secrets and variables → Actions → New repository secret: `HF_TOKEN` w `OPENROUTER_API_KEY`.

**Ntiba (trade-offs):**
- Space khasso ykoun **public** bach les élèves ydkhlo: l'code kayban, walakin secrets w data (dataset privé) ma kaybanoch.
- Ila 48 sa3a ma dkhel 7ta wa7d, kayn3es; awel wa7d ydkhel kaytsna ~1–2 d9i9a.
- Ila t7bes l'serveur fjaa (crash), y9der ytlef akhir ~3 d9aye9. Restart 3adi kaysjel kolchi 9bel.
- Kayn backup kol nhar f dataset (`backups/`, akhir 14 youm).

**Nqel data l9dima (optionnel):** f page dyal Space → Settings → **Pause**. F dataset `SMIYTEK/svt-ai-data` →
Files → Upload → 7et `svt_ai.db` dyalek f dossier `database/`. Mn b3d → Space → **Restart**.

---

## Option A (khass carte): Fly.io

Fly 3ndo "Free plan" fih $5 kol chhar. Had l'app (1 machine 512MB + disque 1GB) katji ta9riban $4/chhar → kat dkhol f $5 l'free.
Khass carte bancaire ghir bach yverifiw (ila fat $5 kaykhalsok, walakin b had l'config ma ghadich tfout).

### 1. Compte + outil
1. Dir compte f https://fly.io (w zid carte f Billing).
2. 7el **PowerShell** w lsa9 hadi bach tinstalli `fly`:
   ```powershell
   powershell -Command "iwr https://fly.io/install.ps1 -useb | iex"
   ```
   Sedd PowerShell w 7elo mn jdid.
3. Connecti:
   ```powershell
   fly auth login
   ```

### 2. Créer l'app
Dkhol l dossier `svt-ai` (li fih `Dockerfile`):
```powershell
cd C:\chemin\vers\svt-ai
fly launch --copy-config --no-deploy
```
- Ila swlek 3la smiya: kteb chi smiya bhal `svt-ai-elprof` (hiya li ghatkoun f l'URL: `https://svt-ai-elprof.fly.dev`).
- Ila swlek "tweak settings?" → **No**.
- Ila swlek 3la Postgres / Redis → **No**.

Dir disque dyal data (1 GB, Madrid):
```powershell
fly volumes create svt_data --region mad --size 1
```
(ila 3tak warning 3la "only one volume" → `y`)

### 3. Les secrets (bdel b dyalek)
Generer SECRET_KEY f PowerShell:
```powershell
-join ((48..57)+(97..122) | Get-Random -Count 48 | % {[char]$_})
```
Copy dak resultat, w dir:
```powershell
fly secrets set SECRET_KEY="LCOPY_HNA" OPENROUTER_API_KEY="sk-or-JDIDA" APP_BASE_URL="https://svt-ai-elprof.fly.dev" OPENROUTER_APP_URL="https://svt-ai-elprof.fly.dev"
```

### 4. Deploy
```powershell
fly deploy --ha=false
```
`--ha=false` mohim: machine wa7da = database wa7da.
Mni tsali: 7el `https://svt-ai-elprof.fly.dev` → khas tban la page d'accueil. HTTPS kayn automatiquement (camera/micro/PWA ghadi ykhdmo f telephone).

### 5. Créer compte admin
```powershell
fly ssh console
```
Dakhel:
```sh
cd /app && flask --app app create-admin elprof
exit
```

### 6. (Optionnel) Nqel data l9dima mn PC dyalek
Ila bghiti comptes w messages li 3ndek f PC:
1. Wqef l'app f PC (sedd `python app.py`).
2. Sift database:
   ```powershell
   fly ssh console -C "mv /data/database/svt_ai.db /data/database/svt_ai.fresh.db"
   fly ssh sftp shell
   put database\svt_ai.db /data/database/svt_ai.db
   ```
   (Ctrl+D bach tkhrej)
3. Uploads: dir zip l dossier `uploads` (clic droit → Compresser) smih `uploads.zip`, w:
   ```powershell
   fly ssh sftp shell
   put uploads.zip /data/uploads.zip
   ```
   ```powershell
   fly ssh console -C "python -m zipfile -e /data/uploads.zip /data/"
   fly apps restart
   ```
   (khass f zip ykoun dossier `uploads` lfou9.)

### 7. Sauvegarde (dirha mra f simana)
```powershell
fly ssh console -C "sh -c 'cd /app && flask --app app backup-db'"
fly ssh console -C "ls /data/database/backups"
fly ssh sftp get /data/database/backups/SMIYA_LI_BANET.db
```

### Mise à jour (version jdida dyal l'app)
Bdel les fichiers f dossier w 3awd: `fly deploy --ha=false`. Data katb9a.

### Logs ila kan chi mochkil
```powershell
fly logs
```

---

## Option B (gratuit 100%, walakin s3iba chwiya): Oracle Cloud Always Free

Oracle kay3tik VM fabor dima (ARM, 2 CPU / 12 GB RAM). Khass carte ghir l verification.
Ntiba: Oracle y9der ysed VM ila b9at "idle" bzaf (CPU < 20% simana kamla), w l'inscription kat refusi carte ba3d lmrat.

1. Compte f https://cloud.oracle.com/free → Create instance: **Ubuntu 24.04**, shape **VM.Standard.A1.Flex** (1–2 OCPU, 6–12 GB). Telecharge la clé SSH.
2. F "Virtual Cloud Network → Security List": zid Ingress rules l ports **80** w **443** (TCP, source 0.0.0.0/0).
3. Mn PowerShell, sift dossier l serveur:
   ```powershell
   scp -i C:\chemin\cle.key -r C:\chemin\vers\svt-ai ubuntu@IP_DYAL_SERVEUR:~/
   ssh -i C:\chemin\cle.key ubuntu@IP_DYAL_SERVEUR
   ```
4. F serveur:
   ```sh
   cd ~/svt-ai
   bash deploy/oracle-setup.sh
   cp .env.production.example .env
   nano .env          # 3mer SECRET_KEY, OPENROUTER_API_KEY, DOMAIN, APP_BASE_URL
   exit
   ```
   `DOMAIN` bla ma techri domaine: IP b tirets + `.sslip.io`, ex: `141-147-1-2.sslip.io`.
   `APP_BASE_URL=https://141-147-1-2.sslip.io`
5. 3awd dkhol b ssh, w:
   ```sh
   cd ~/svt-ai && docker compose up -d --build
   docker compose exec app flask --app app create-admin elprof
   ```
6. 7el `https://DOMAIN_DYALEK`. Sauvegarde kat dar automatiquement kol nhar 3h (f `data/database/backups`).

---

## Appels vidéo (WebRTC)
B STUN l'gratuit, appels kaykhdmo f ktar mn réseaux. Ila chi élèves (4G / wifi dyal lycée) ma tsm3och, khass serveur TURN; zido f `CALL_ICE_SERVERS` mn b3d.
