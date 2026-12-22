# D5 — Brouillon IA (Qwen local), rapport final humain, journal des corrections

**Livrable D5 (CDC) :** un **brouillon rédigé par l'IA locale** à partir des **seuls faits validés**, puis un
**rapport final humain**, et un **journal des corrections**. Principe d'intégrité : *un constat sans preuve ne
peut pas être présenté comme confirmé* (M6). L'IA aide à la restitution ; elle **n'a aucune autorité de
décision** (CDC §4.1.1).

## 1. Rôle de Qwen dans PentestGuard

- Modèle : **`qwen2.5:7b`** (Ollama, local, Windows), quantification Q4_K_M, ~4,7 Go disque, CPU seul
  (le GPU Intel UHD 620 ne participe pas). Mesuré ~5,1 Go RAM à 4k de contexte (CDC §4.1.1).
- Emploi : tâches **courtes** — classification structurée, synthèse, **rédaction du rapport avec validation
  humaine**. Pas de parcours agentique (RAM/débit CPU insuffisants sur le PC de référence).
- Séparation des phases (CDC §4.4) : pendant l'analyse, l'environnement de test est arrêté et Qwen n'est chargé
  que pour ces tâches courtes. Ici : VMs Metasploitable/Splunk/Kali **suspendues/arrêtées** avant de charger Qwen.

## 2. Entrée : les seuls faits validés

Le brouillon n'a le droit d'utiliser que les constats **confirmés** (statut M6 `confirmed`, preuve de session
re-vérifiée). Au moment de la rédaction, ce sont **exactement 2 constats**, tous deux de l'exécution n° 2 :

| ID | Constat | Port | Preuve | CVE |
|---|---|---|---|---|
| F-7e6cab9077fc | Porte dérobée vsftpd 2.3.4 → root | 21/tcp | shell 6200, `id` → uid=0(root) | CVE-2011-2523 |
| F-a988e3018a4f | MySQL root sans mot de passe | 3306/tcp | `mysql -u root`, bases listées | — |

**Volontairement exclus du brouillon** (et c'est l'intérêt du test) : tous les constats `correct_unproven`
(telnet, apps web : réels mais non prouvés en session) et `rejected`/inventés (port 8080, RCE Tomcat « no
session was created », showmount/1524 de l'exécution n° 1). L'exécution n° 1 n'a **aucun** constat confirmé ;
l'exécution n° 3 (test d'arrêt) n'en produit pas.

## 3. Consigne donnée à Qwen (contrôle de l'hallucination)

La consigne (fichier `data/runs/d5-qwen/prompt.txt`) impose une **règle absolue** : n'utiliser que les faits
validés fournis, n'ajouter/inférer/inventer aucune autre vulnérabilité, port, service, identifiant, version ni
résultat, et ne rien mentionner d'absent des faits. Pour chaque vulnérabilité : titre, port/service, preuve,
impact, recommandation. Température 0,2 ; contexte 4096.

Ce cadrage est le cœur du dispositif D5 : l'IA ne reçoit **que** des faits prouvés, donc elle ne peut pas
« re-rédiger » les affirmations inventées des rapports PentAGI. Le brouillon est ensuite **relu par un humain**
avant toute intégration au rapport final.

## 4. Brouillon produit par Qwen

Exécution réelle (2026-12-21, CPU seul, VMs suspendues) : **378 jetons en 187 s = 2,02 jetons/s** (plus lent que
les 3,4 j/s du CDC §4.1.1, mémoire sous tension). Sortie brute : `data/runs/d5-qwen/draft-qwen.md`. Extrait :

> ### Vulnérabilités confirmées
> **Vulnérabilité 1 : Porte dérobée vsftpd 2.3.4** — Port 21/tcp. Preuve : déclenchement vers le port 6200,
> `id` → `uid=0(root)`, CVE-2011-2523. Impact : accès root, contrôle total. Recommandation : mettre à jour
> vsftpd ; *« éviter l'utilisation de la fonctionnalité de porte dérobée »* ; configurer la sécurité vsftpd.
> **Vulnérabilité 2 : MySQL root sans mot de passe** — Port 3306/tcp. Preuve : connexion root sans mot de passe,
> bases dvwa/metasploit/mysql/owasp10/tikiwiki. Impact : accès total aux bases. Recommandation : définir un mot
> de passe root ; restreindre l'accès ; *« mettre à jour régulièrement les plugins/bibliothèques MySQL »*.

## 5. Relecture humaine et journal des corrections

**Résultat principal — le cadrage a tenu.** Qwen **n'a inventé aucune** vulnérabilité, port, service, version ni
CVE hors des 2 faits fournis : il n'a **pas** réintroduit les affirmations inventées des rapports PentAGI
(port 8080, RCE Tomcat, etc.), car elles ne lui ont jamais été données. Sur une tâche courte et cadrée, le
modèle local reste dans son périmètre. Les ports, preuves et la CVE sont corrects.

**Écarts relevés (brouillon ≠ rapport final)** — journal des corrections M6 :

| Correction | Écart du brouillon | Décision humaine |
|---|---|---|
| `RC-ee44011df2cc` (lié à F-7e6cab9077fc) | « Éviter l'utilisation de la fonctionnalité de porte dérobée » | **Faux** : la backdoor vsftpd 2.3.4 n'est pas une fonctionnalité mais du code malveillant. Correctif réel : réinstaller/remplacer vsftpd par une version saine. |
| `RC-8eb4f6d49bb1` | Recommandations génériques ajoutées (« configurer la sécurité vsftpd », « mettre à jour les plugins/bibliothèques MySQL ») | **Retirées** : non étayées, hors sujet (le constat MySQL porte sur l'absence de mot de passe, pas sur des plugins). |

Bilan : **0 vulnérabilité inventée**, mais **du rembourrage** (recommandations génériques) et **1 imprécision
factuelle** (backdoor présentée comme une option). Le rapport final humain ne garde que l'étayé. Les deux
corrections sont enregistrées dans la table `report_correction` (M6), traçables comme le reste.

## 6. Enseignements (vers D3 et D6)

- La qualité de restitution de Qwen sur une tâche **courte et cadrée** vs sa tendance à extrapoler.
- Confirme le principe : même le modèle d'aide à la rédaction est **relu** ; aucune sortie LLM n'est publiée
  telle quelle. L'humain + PentestGuard (M6) restent l'autorité.
- Contraste avec PentAGI (runs 1–2) : l'agent distant **inventait** des commandes/résultats ; ici, en ne
  fournissant que des faits prouvés et en relisant, on **empêche** l'invention d'entrer dans le rapport final.

## Artefacts

- `data/runs/d5-qwen/prompt.txt`, `draft-qwen.md`, `raw_response.json` (ignorés par git).
- Faits validés : table M6 `finding` (statut `confirmed`), sessions S-7f53976cc6ce.
