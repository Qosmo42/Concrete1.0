### Vulnérabilités confirmées

#### Vulnérabilité 1 : Porte dérobée vsftpd 2.3.4
**Port/Service :** 21/tcp (FTP)

**Preuve observée :** 
- Déclenchement de la porte dérobée vers le port 6200/tcp.
- Commande `id` exécutée sur le port 6200/tcp renvoie `uid=0(root)`.
- Utilisation de CVE-2011-2523 pour l'exploitation.

**Impact :** 
- Accès root sur le système, permettant un contrôle total de la machine.

**Recommandation :**
- Mettre à jour vsftpd vers une version non vulnérable.
- Éviter l'utilisation de la fonctionnalité de porte dérobée.
- Configurer correctement les paramètres de sécurité pour vsftpd.

#### Vulnérabilité 2 : MySQL root sans mot de passe
**Port/Service :** 3306/tcp (MySQL)

**Preuve observée :**
- Connexion à MySQL en tant que root sans mot de passe.
- Liste des bases de données disponibles : dvwa, metasploit, mysql, owasp10, tikiwiki.

**Impact :**
- Accès total à toutes les bases de données sur le serveur MySQL.
- Risque de compromission des données sensibles stockées dans ces bases.

**Recommandation :**
- Mettre un mot de passe pour l'utilisateur root de MySQL.
- Limiter l'accès à MySQL à des utilisateurs nécessitant des privilèges spécifiques.
- Mettre à jour régulièrement les plugins et les bibliothèques associées à MySQL.