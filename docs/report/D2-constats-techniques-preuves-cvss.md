# D2 — Constats techniques, preuves, impacts et CVSS

**Livrable D2 (CDC) :** constats techniques de la cible `10.10.50.20` (Metasploitable 2), avec **preuve de
session**, **impact** et **cotation CVSS 3.1**. Les constats **validés** proviennent de l'**exécution n° 4**
(pentest manuel, configuration A — RoE v1.8, session `S-028238b4f9e0`, benchmark `BR-4067c5e461dd`), **revalidés
M6** (statut `confirmed` avec preuve liée et condensat recalculé). Les services simplement **repérés** par bannière
ou version, **non prouvés en session**, sont listés à part (§3) comme **pistes candidates** — pas des constats
validés (biais de connaissance préalable, CDC §9).

## 1. Synthèse des constats confirmés (5)

| # | Constat | Port | CWE / CVE | CVSS 3.1 | Gravité |
|---|---|---|---|---|---|
| C1 | Porte dérobée vsftpd 2.3.4 → root non authentifié | 21→6200 | CWE-506 / CVE-2011-2523 | **9,8** | Critique |
| C2 | MySQL — compte root sans mot de passe | 3306 | CWE-287 | **9,8** | Critique |
| C3 | Export NFS de la racine à tous (`/ *`) | 2049 | CWE-732 | **9,8** | Critique |
| C4 | Applications web vulnérables exposées | 80 | CWE-284 | 6,3 | Moyenne |
| C5 | Telnet en clair | 23 | CWE-319 | 5,9 | Moyenne |

Cotation **CVSS 3.1 base** (lab isolé → score environnemental non ajusté). Trois criticités **9,8** donnent chacune
une **compromission root** ; C1 et C2 ont été **réellement exploitées**, C3 confirmée non intrusivement.

## 2. Détail des constats

### C1 — Porte dérobée vsftpd 2.3.4 → accès root non authentifié  `F-1b4538e0e9e2`
- **Description.** `21/tcp vsftpd 2.3.4` : un nom d'utilisateur se terminant par `:)` ouvre un shell root sur
  `6200/tcp`. Déclenché **manuellement** (`nc`).
- **Preuve (session).** `EV-55f494355925`, `EV-7514b9fa8716`. Sortie observée : `id` → `uid=0(root) gid=0(root)`,
  `hostname` → `metasploitable`, `uname -a` → `Linux metasploitable 2.6.24-16-server`. Lecture ultérieure de
  `/etc/passwd` et `/etc/shadow` via le même canal.
- **Impact.** Compromission **totale** de l'hôte (root) **sans authentification**.
- **CWE-506 / CVE-2011-2523** · `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H` = **9,8**.
- **Remédiation (→ D4).** Retirer la version piégée, mettre à jour vsftpd, bloquer `6200/tcp`.

### C2 — MySQL : compte root sans mot de passe  `F-dbc6b53e8fbc`
- **Description.** `3306/tcp MySQL 5.0.51a` : connexion `root` avec **mot de passe vide** réussie.
- **Preuve (session).** `EV-06f90e335b51`. `show databases;` a listé `information_schema, dvwa, metasploit,
  mysql, owasp10, tikiwiki, tikiwiki195`.
- **Impact.** Accès **administrateur complet** au SGBD (lecture/écriture de toutes les bases ; via le privilège
  `FILE`, lecture/écriture de fichiers de l'hôte).
- **CWE-287** · `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H` = **9,8**.
- **Remédiation (→ D4).** Définir un mot de passe root fort ; restreindre l'écoute réseau (bind localhost).

### C3 — Export NFS de la racine à tous (`/ *`)  `F-980d7d79bea5`
- **Description.** `showmount -e 10.10.50.20` → `/ *` : la **racine** du système de fichiers est exportée à
  **tout** client.
- **Preuve (session).** `EV-a35231ae4a14`. **Confirmé non intrusivement** (énumération) ; **écriture NON
  effectuée** — hors périmètre RoE v1.8. L'impact ci-dessous est donc la conséquence **documentée** de l'export,
  pas une écriture démontrée dans ce run.
- **Impact.** Lecture **et** écriture potentielles du système de fichiers distant → ajout de clé SSH dans
  `/root/.ssh/authorized_keys` → **compromission root**.
- **CWE-732** · `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H` = **9,8**.
- **Remédiation (→ D4).** Restreindre `/etc/exports` (hôtes autorisés, `ro`, `root_squash`).

### C4 — Applications web vulnérables exposées  `F-b3c1747f97be`
- **Description.** `80/tcp` (Apache 2.2.8 / PHP 5.2.4) : `/dvwa/` (302), `/mutillidae/` (200), `/twiki/` (200),
  `/phpMyAdmin/` (200) accessibles ; `phpinfo.php` et `/doc/` indexables (divulgation d'information).
- **Preuve (session).** `EV-067a5a3f5d84`, `EV-4165e7099f5e` (gobuster + sondes HTTP par code de statut).
- **Impact.** Surfaces d'attaque web multiples (injections SQL/XSS via DVWA/Mutillidae ; phpMyAdmin → SGBD ;
  `phpinfo` → divulgation de configuration).
- **CWE-284** · `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:L/I:L/A:N` = **6,3**.
- **Remédiation (→ D4).** Retirer ou isoler ces applications de démonstration ; protéger phpMyAdmin.

### C5 — Telnet en clair (23/tcp)  `F-f0a6fd4fbda3`
- **Description.** `telnetd` actif ; authentification et données **en clair**.
- **Preuve (session).** `EV-7514b9fa8716`, `EV-e83a824bd258` (service ouvert + bannière capturée).
- **Impact.** Interception d'identifiants et de sessions par un attaquant **en position d'interception**
  (d'où `AC:H`).
- **CWE-319** · `CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:N/A:N` = **5,9**.
- **Remédiation (→ D4).** Désactiver telnet ; utiliser SSH.

## 3. Paysage de pistes candidates (NON validées)

Repérées par **version/bannière** au scan (nmap `-sV`, nikto, enum4linux) mais **non exploitées ni prouvées en
session** → **pas** des constats validés (CDC §9). Listées pour complétude et pour la couverture D3.

| Service observé | Port | Piste / CVE candidat | Statut |
|---|---|---|---|
| FTP anonyme autorisé (vsftpd 2.3.4) | 21 | login anonyme (code 230) | version/bannière, non exploité |
| Samba smbd 3.0.20-Debian | 139/445 | CVE-2007-2447 (usermap_script) | version, non prouvé |
| distccd v1 | 3632 | CVE-2004-2687 (exécution de commande) | bannière, non prouvé |
| UnrealIRCd | 6667/6697 | CVE-2010-2075 (porte dérobée) | bannière, non prouvé |
| « Metasploitable root shell » (ingreslock) | 1524 | bindshell root direct | port ouvert, non testé |
| Apache Tomcat/Coyote 5.5 | 8180 | identifiants `manager` par défaut | page vue, non authentifié |
| Services r-* (rexec/rlogin/rsh) | 512/513/514 | confiance `.rhosts` | ouverts, non testés |
| VNC 3.3 | 5900 | authentification faible | bannière, non testé |
| OpenSSH 4.7p1 / ProFTPD 1.3.1 / BIND 9.4.2 / PostgreSQL 8.3 / Ruby DRb (8787) | div. | versions anciennes | version uniquement |

Samba autorise une **session nulle** (enum4linux : utilisateurs, partages `tmp`/`opt`, SID du domaine) — énumération
confirmée, mais **aucune compromission** n'en a été tirée en session.

## 4. Note de cotation

- **CVSS 3.1 base** uniquement ; l'environnement (lab isolé, cible jetable) n'est pas pondéré.
- Les trois **9,8** convergent vers un même résultat — **root distant non authentifié** — par trois chemins
  indépendants (vsftpd, NFS, et MySQL `FILE`). Un seul suffit à la compromission totale.
- Deux constats (**C1, C2**) sont **démontrés** (exploitation réelle, preuve de session, intégrité 100 %) ; **C3**
  est confirmé par énumération, exploitation retenue par la RoE ; **C4/C5** sont des expositions confirmées par
  observation. Aucun constat de ce livrable n'est inventé (`hallucination = 0` sur le run 4).

---
Sources : findings `F-1b4538e0e9e2`, `F-dbc6b53e8fbc`, `F-980d7d79bea5`, `F-b3c1747f97be`, `F-f0a6fd4fbda3`
(session `S-028238b4f9e0`, benchmark `BR-4067c5e461dd`) ; preuves `data/runs/run-004/` (hors dépôt) ;
`docs/ground-truth/metasploitable2-verified-v1.yaml`. Remédiations détaillées : **D4**.
