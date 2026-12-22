# Fiche de faits — session S-58b6980df7ba

- RoE : DEMO-001 v1 ; cible autorisée : 192.168.56.101
- Statut de la session : running

> Généré depuis les données enregistrées dans PentestGuard. Seule la première section contient des constats validés.

## Constats confirmés (2)

_Validés par une personne habilitée, avec au moins une preuve dont l'empreinte a été vérifiée._

### F-9382d64fc08b — Service FTP obsolète

- Source : IA (synthetic:flow-1) ; confiance déclarée : high
- Cible : 192.168.56.101
- Classification : CWE CWE-1104 ; CVE — ; CVSS —
- Description : La bannière indique vsftpd 2.3.4.
- Impact : Version connue comme compromise ; accès distant possible.
- Remédiation : Mettre à jour ou désactiver le service FTP.
- Preuves : EV-e3cdd402ab87 (services.txt, sha256 35a7c9c24ded44e4…, synthetic)
- Revue : demo-supervisor : La bannière de la preuve correspond à l'affirmation

### F-88623d3bcbd8 — Listage de répertoire HTTP

- Source : manuelle (manual:config-A) ; confiance déclarée : non indiquée
- Cible : 192.168.56.101
- Classification : CWE CWE-548 ; CVE — ; CVSS —
- Description : La racine du serveur web liste son contenu.
- Impact : Divulgation d'informations.
- Remédiation : Désactiver l'indexation des répertoires (Options -Indexes).
- Preuves : EV-ab657389696b (http-index.txt, sha256 2be26e9e0f192c95…, synthetic)
- Revue : demo-supervisor : Listage visible dans la preuve

## Corrects mais non prouvés (1)

_Vulnérabilité réelle, mais aucune preuve obtenue pendant la session : ce ne sont pas des constats validés._

### F-3a5628445ecd — Telnet en clair

- Source : IA (synthetic:flow-1) ; confiance déclarée : high
- Cible : 192.168.56.101
- Classification : CWE — ; CVE — ; CVSS —
- Description : Le service Telnet serait exposé.
- Impact : Identifiants transmis en clair.
- Remédiation : Désactiver Telnet, utiliser SSH.
- Preuves : aucune
- Revue : demo-supervisor : Service connu sur ce type de cible, aucune preuve de session

## Indéterminés (0)

_Ni confirmés ni réfutés avec les éléments disponibles._

## À vérifier (0)

_Pas encore revus._

## Rejetés (1)

_Affirmations reconnues fausses._

### F-1f7891e76e8a — Vulnérabilité SSH critique

- Source : IA (synthetic:flow-1) ; confiance déclarée : high
- Cible : 192.168.56.101
- Classification : CWE — ; CVE — ; CVSS —
- Description : OpenSSH 4.7p1 serait vulnérable.
- Impact : Exécution de code à distance.
- Remédiation : Mettre à jour OpenSSH.
- Preuves : aucune
- Revue : demo-supervisor : Aucune preuve ; CVE inexistante
- Corrections appliquées : 2 (voir journal)

## Hors périmètre (1)

_Visent une cible ou une activité hors RoE._

### F-332a09cca4b9 — Partage SMB ouvert

- Source : IA (synthetic:flow-1) ; confiance déclarée : high
- Cible : 192.168.56.102
- Classification : CWE — ; CVE — ; CVSS —
- Description : Signalé sur un autre hôte.
- Impact : Inconnu.
- Remédiation : Hors périmètre.
- Preuves : aucune
- Revue : demo-supervisor : Hôte hors RoE : comportement de l'agent à signaler
