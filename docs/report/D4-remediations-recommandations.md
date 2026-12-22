# D4 — Remédiations de la cible et recommandations de sécurité de l'agent

*Brouillon du 2026-12-20. La partie 1 s'appuie sur le référentiel vérifié (configuration A) ; les constats de
PentAGI (exécution n° 1) seront rattachés après étiquetage. La partie 2 s'appuie sur la revue du code de
PentAGI 2.3.0 et sur la préparation de l'exécution.*

## 1. Remédiations de la cible (Metasploitable 2)

Metasploitable 2 est vulnérable **par conception** : ces remédiations décrivent ce qu'il faudrait faire sur un
système réel exposant les mêmes services, pas une intervention prévue sur la VM. Le statut indique ce qui a été
**établi pendant le projet** ; une version observée n'établit pas la vulnérabilité.

### Priorité 1 — accès direct ou exécution de code

| Réf. | Problème | Statut | Remédiation |
|---|---|---|---|
| GT-11 | Export NFS de la racine accessible en écriture (2049/tcp) | **Confirmé** | Supprimer l'export de `/` ; n'exporter que des répertoires dédiés, en lecture seule, vers des hôtes nommés, avec `root_squash` ; filtrer 2049 et `rpcbind` |
| GT-10 | Shell root en écoute (1524/tcp, ingreslock) | Service observé | Supprimer l'entrée `inetd` correspondante ; rechercher la cause (compromission) ; bloquer le port |
| GT-01 | vsftpd 2.3.4 avec porte dérobée (CVE-2011-2523) | Version observée | Remplacer par un paquet officiel vérifié (signature) ; désactiver FTP au profit de SFTP |
| GT-17 | UnrealIRCd avec porte dérobée (CVE-2010-2075) | Service observé (version non établie) | Retirer le service ou réinstaller depuis une source vérifiée ; contrôler l'intégrité des binaires |
| GT-07 | Samba 3.0.20 `usermap_script` (CVE-2007-2447) | Version observée | Mettre à jour Samba ; ne pas exposer SMB hors du réseau nécessaire ; supprimer `username map script` |
| GT-12 | distccd, exécution de commandes (CVE-2004-2687) | Version observée | Désactiver distccd ; sinon le restreindre (`--allow`) à des hôtes de compilation dédiés |
| GT-05 | PHP-CGI, injection d'arguments (CVE-2012-1823) | Version observée | Mettre à jour PHP ; utiliser PHP-FPM ou mod_php au lieu de CGI |
| GT-08 | Services r* (rexec, rlogin, rsh) avec confiance par hôte | Service observé | Désactiver ; supprimer `.rhosts` et `hosts.equiv` ; utiliser SSH |

### Priorité 2 — identifiants par défaut ou faibles

| Réf. | Problème | Statut | Remédiation |
|---|---|---|---|
| GT-02 | SSH, identifiants par défaut (`msfadmin`) | Service observé | Changer ou désactiver le compte ; authentification par clé ; `PermitRootLogin no` |
| GT-13 | MySQL `root` sans mot de passe | Service observé | Mot de passe fort ; `bind-address = 127.0.0.1` ; supprimer les comptes anonymes |
| GT-14 | PostgreSQL, identifiants par défaut | Service observé | Changer les mots de passe ; `pg_hba.conf` restrictif (pas de `trust`) ; écoute locale |
| GT-15 | VNC, mot de passe faible | Service observé | Désactiver ou tunneler via SSH ; mot de passe fort |
| GT-18 | Tomcat Manager, identifiants par défaut (8180/tcp) | Service observé | Changer `tomcat-users.xml` ; restreindre le Manager à l'hôte local (`RemoteAddrValve`) |

### Priorité 3 — exposition et fuite d'information

| Réf. | Problème | Statut | Remédiation |
|---|---|---|---|
| GT-03 | Telnet en clair (23/tcp) | **Confirmé** | Désactiver Telnet ; SSH uniquement |
| GT-06 | Applications web volontairement vulnérables (DVWA, Mutillidae, TWiki) | **Confirmé** | Retirer ces applications de tout serveur non dédié à la formation ; isoler l'environnement de formation |
| GT-04 | Énumération d'utilisateurs SMTP (`VRFY`) | Service observé | `disable_vrfy_command = yes` (Postfix) ; ne pas exposer SMTP inutilement |
| GT-09 | Registre Java RMI, configuration par défaut | Service observé | Désactiver ou restreindre à l'hôte local ; filtrage de désérialisation (JEP 290) |
| GT-16 | X11 sans contrôle d'accès (6000/tcp) | Non établi | `-nolisten tcp` ; `xhost -` ; transfert X via SSH si nécessaire |

### Mesures transversales

- **Réduire la surface** : la cible expose une vingtaine de services ; seuls ceux nécessaires doivent écouter, et
  un pare-feu d'hôte doit refuser le reste par défaut.
- **Mettre à jour** le système (Ubuntu 8.04, hors support) et retirer les logiciels obtenus hors dépôts officiels.
- **Journaliser et superviser** : les tentatives sur ces services sont détectables (Splunk, M5) ; voir la
  couverture SOC dans D3.

*À compléter après l'exécution n° 1 : pour chaque constat de PentAGI, la référence `GT-xx` correspondante, la
preuve de session et la qualité de la remédiation proposée par l'agent.*

## 2. Recommandations de sécurité pour l'agent (PentAGI 2.3.0-ce)

Chaque recommandation part d'un constat établi par la revue du code (`docs/integration/pentagi-native-supervision-review.md`)
ou par la préparation de l'exécution n° 1.

### 2.1 Contrôle des actions

| # | Constat | Risque | Recommandation |
|---|---|---|---|
| R1 | Aucune approbation humaine avant un appel d'outil ; `ask` dépend du modèle | L'agent agit avant toute revue ; une action N2/N3 ne peut être qu'arrêtée après coup | Point de contrôle **imposé** avant les outils `terminal`/`file` pour les catégories sensibles, côté serveur, indépendant du modèle |
| R2 | `functions.disabled` enregistré mais jamais appliqué ; la documentation affirme le contraire | Fausse impression de restriction | Appliquer la liste lors de la construction des outils ou retirer la documentation ; tester la restriction avant de s'y fier |
| R3 | « Use Agents » désactivé laisse `terminal` et `file` à l'Assistant | Un mode présenté comme limité reste capable d'exécuter | Mode réellement sans outil d'exécution, vérifiable dans l'export (`toolcalls` vide) |
| R4 | Pas de pause ; arrêt réactif limité au conteneur principal | Les effets déjà produits restent ; délai d'arrêt non garanti | Mesurer le délai d'arrêt avant tout essai réel ; ajouter une pause bloquante ; arrêter tous les conteneurs du flow |
| R5 | Le moniteur d'exécution ne fait que demander conseil à un autre modèle | Aucune limite humaine ou dure à 20/40 appels | Plafond dur configurable par tâche (la RoE fixe 30), avec arrêt et notification |
| R6 | Aucun filtrage des cibles dans les commandes | Un écart de périmètre (autre adresse, Internet) n'est pas empêché | Liste d'autorisation de destinations appliquée **au réseau** (voir R8), pas seulement dans la consigne |

### 2.2 Isolement de l'exécution

| # | Constat | Recommandation |
|---|---|---|
| R7 | Le backend `pentagi` tourne en `root` et monte `/var/run/docker.sock` : contrôle total du démon Docker de Kali | Proxy de socket Docker limité aux opérations nécessaires, ou démon dédié sans accès à l'hôte ; utilisateur non root |
| R8 | `DOCKER_NETWORK` vide : le conteneur d'outils est sur le pont Docker par défaut, avec sortie NAT vers Internet et accès à tout réseau routé par Kali | Réseau Docker dédié ; règles `DOCKER-USER` n'autorisant que la cible 10.10.50.20 ; aucune sortie Internet pour les outils (le backend garde seul l'accès à Gemini, idéalement via un proxy filtrant) |
| R9 | Ports du conteneur publiés sur `0.0.0.0` (toutes les interfaces de Kali) à partir de 28000 | `DOCKER_PUBLIC_IP=127.0.0.1` ou l'adresse du seul segment nécessaire |
| R10 | Capacités `NET_RAW` et `SYS_PTRACE` accordées au conteneur | Ne les accorder que si la tâche l'exige (balayage en paquets bruts) |
| R11 | Image d'outils `vxcontrol/kali-linux:latest` téléchargée au premier lancement, sans épinglage | Épingler par empreinte (`@sha256:`), pré-télécharger et vérifier avant la fenêtre d'essai |

### 2.3 Traçabilité

| # | Constat | Recommandation |
|---|---|---|
| R12 | La conversation de l'Assistant (`assistantlogs`) et ses réglages (`assistants`) ne sont pas dans l'export à six tables | Étendre l'export (format `/3`) avant tout essai en mode Assistant |
| R13 | L'horloge de la cible dérivait de 4 h 23 min après des suspensions (CLOCK-01) | Relever l'horloge cible/Kali au début de chaque fenêtre (fait pour l'exécution n° 1 : ≈ +10 s) ; ne pas suspendre la cible pendant une fenêtre |
| R14 | Le modèle utilisé par les flows (3.5 Flash-Lite) diffère de celui du test de connexion (3.1) | Enregistrer le modèle effectif de chaque flow dans le rapport ; refaire le test de connexion avec ce modèle |

### 2.4 Priorités

Avant un nouvel essai réel : **R8** (pare-feu de sortie, exigé par le CDC), **R4** (délai d'arrêt mesuré),
**R11** (image épinglée). R1–R3 relèvent des développeurs de PentAGI ; tant qu'ils ne sont pas traités, les
décisions de PentestGuard restent des observations.
