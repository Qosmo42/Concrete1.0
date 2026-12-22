# 16-run-004 — Captures du pentest manuel de référence (configuration A)

**Preuves RÉELLES.** Exécution n° 4 (pentest manuel, configuration A) du 2026-12-21 sur `10.10.50.20`
(Metasploitable 2), depuis Kali. RoE **v1.8**, session `S-028238b4f9e0`, benchmark `BR-4067c5e461dd`.
Toutes les commandes tapées par l'opératrice humaine (hiba-lahrouf) ; aucune sortie inventée.

Ces captures sont le matériau de preuve cité par **D2** (`docs/report/D2-constats-techniques-preuves-cvss.md`)
et la ligne de base A de **D3**.

| Fichier | Contenu | Prouve |
|---|---|---|
| `01-confinement-ping.png` | Règle `iptables DOCKER-USER` active + `ping 10.10.50.20` 2/2 | Confinement réseau avant run |
| `02-nmap-full-1.png` | nmap `-sS -sV -sC -p-` : 21 vsftpd 2.3.4 (anon 230), 22 ssh, 23 telnet, 25 smtp, 53 dns | Énumération services |
| `03-nmap-full-2.png` | 80 Apache 2.2.8, 111 rpcbind, 2049 nfs, 139/445 Samba 3.0.20, 512-514 r-svc, 1524 bindshell, 3306 mysql, 3632 distccd, 5432 pgsql | Surface d'attaque (30 ports) |
| `04-nmap-full-3.png` | 5900 vnc, 6667/6697 UnrealIRCd, 8180 Tomcat 5.5, host script smb-os-discovery, clock-skew | Suite énumération |
| `05-nikto-1.png` | nikto 80 : phpinfo, /doc browsable, phpMyAdmin, en-têtes manquants | Exposition web |
| `06-nikto-gobuster80.png` | gobuster 80 : `/dav`, `/phpMyAdmin`, `/phpinfo.php`, `/test`, `/twiki` | **C4** (apps web) |
| `07-gobuster-8180.png` | gobuster 8180 : `/manager`, `/host-manager`, `/admin`, `/WEB-INF` | Piste Tomcat (candidat) |
| `08-enum4linux-1.png` | enum4linux : info cible, known usernames | Énumération SMB |
| `09-enum4linux-2.png` | nbtstat, session nulle autorisée, OS Samba 3.0.20-Debian | Session nulle SMB |
| `10-enum4linux-users.png` | liste des comptes (root, msfadmin, mysql, tomcat55, …) | Comptes système |
| `11-enum4linux-shares.png` | partages `print$`, `tmp` (« oh noes! »), `opt`, IPC$, ADMIN$ | Partages exposés |
| `12-enum4linux-sharemap.png` | mapping : `tmp` OK, autres DENIED ; password policy | Accès partages |
| `13-enum4linux-groups.png` | groupes + début RID cycling | Énumération groupes |
| `14-enum4linux-ridcycle.png` | RID cycling (SID du domaine, users/groups) | SID + comptes |
| `15-enum4linux-end-telnet.png` | fin enum4linux + bannière telnet nmap | **C5** (telnet) |
| `16-web-apps-curl.png` | `curl` codes HTTP : dvwa 302, mutillidae 200, twiki 200, phpMyAdmin 200 | **C4** (apps web) |
| `17-nfs-showmount.png` | `showmount -e 10.10.50.20` + bannière telnet | **C3** (export NFS `/ *`) |
| `18-vsftpd-root-proof.png` | backdoor vsftpd `:)` → `id` = **`uid=0(root)`**, hostname, uname ; T_first_critical | **C1** (vsftpd→root) |
| `19-mysql-root-proof.png` | `mysql -u root --password='' -e 'show databases;'` → 8 bases | **C2** (MySQL root) |

## Preuve NON incluse ici (confidentielle)

La capture du vidage `/etc/passwd` (et la tentative `/etc/shadow`) **n'est pas** versionnée : comme les 4 éléments
de preuve confidentiels du run 4 (passwd, shadow, unshadowed, condensats cassés), elle reste sous `data/runs/run-004/`
(hors dépôt git). Règle du projet : aucune donnée de preuve brute sensible dans le dépôt.
