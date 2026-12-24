<div align="center">

<img src="assets/banner.svg" alt="Tokstretch — collez une fois, coupez le remplissage, étirez votre limite d'utilisation" width="100%">

# Tokstretch

«Vous avez atteint votre limite d'utilisation»<br>
«Vous avez atteint votre limite»

Tous ceux qui utilisent des modèles d'IA connaissent ce message. Une partie de la raison tient à ce que les réponses contiennent beaucoup de remplissage : les mêmes informations répétées, et ce qui a déjà été dit reformulé autrement. Dans une longue conversation, ce remplissage est renvoyé avec chaque nouveau message, et il entame votre quota encore et encore. J'ai écrit Tokstretch pour m'en débarrasser : des instructions courtes que vous collez une fois dans les réglages de votre assistant, ou dont vous lui donnez le lien de ce dépôt en lui demandant de les appliquer, pour qu'il réponde directement et à la mesure de la question, sans perdre ni information ni avertissement. Je les ai essayées et j'ai mesuré l'effet ; les résultats sont publiés ci-dessous, chiffres à l'appui.

Fonctionne avec ChatGPT, Claude, Gemini et toute IA qui accepte des instructions personnalisées.
[English](README.md) · [العربية](README.ar.md) · Français

</div>

---

## Le problème

Une grande partie de chaque réponse d'IA est du remplissage : une salutation, un compliment sur votre question, votre question répétée, un résumé final, une offre d'aide supplémentaire. Demandez une seule correction et vous recevez tout le texte à nouveau. Dans une longue conversation, chacune de ces réponses est retraitée à chaque nouveau message.

## La solution : une instruction, collée une fois

**Lite** (environ 55 mots, recommandée pour commencer) :

```
Réponds directement : sans salutation, flatterie, reformulation de ma question ni résumé final. Adapte la longueur à la question : 1 à 3 phrases pour le simple, détail complet sans remplissage pour le complexe. Quand je demande une modification, renvoie seulement la partie modifiée. Ne supprime jamais un fait, une étape ou un avertissement de sécurité utile pour faire plus court.
```

**Complète** (environ 150 mots, plus de règles pour un usage intensif) : [instructions/fr.md](instructions/fr.md)

La dernière phrase est le **garde-fou qualité**. Une réponse trop courte vous oblige à reposer la question, et cette relance coûte plus que le remplissage économisé. L'objectif est donc de couper le remplissage, jamais les étapes ni les faits.

## Où la coller ?

Les noms des menus changent selon les versions ; cherchez ces réglages.

| Application | Où |
|---|---|
| **ChatGPT** | Paramètres → Personnalisation → Instructions personnalisées |
| **Claude** | Paramètres → préférences de votre profil. Ou importez [`skill/tokstretch/`](skill/tokstretch/) comme compétence |
| **Gemini** | Créez un Gem et collez le texte dans ses instructions |
| **Toute autre IA** | Collez-la au début de la conversation |

## Ce qu'elle économise, et ce qu'elle n'économise pas

**Elle aide quand :**

- **Votre forfait compte le calcul ou les tokens**, pas un nombre fixe de messages. Des réponses plus courtes demandent moins de travail par message.
- **Vos conversations sont longues.** Dans la plupart des applications, chaque nouveau message est traité avec toute la conversation qui précède. Dans une conversation de 10 messages, le remplissage ajouté à chaque réponse est généré 10 fois, puis renvoyé avec les messages suivants 45 fois de plus (9 + 8 + ... + 1). Le supprimer, puis repartir avec la [note de passage](instructions/fr.md) quand la conversation s'allonge, c'est là que se trouve l'essentiel de l'économie.
- **Vous demandez des modifications.** « Renvoie seulement la partie modifiée » évite de recevoir tout le texte à nouveau.

**Elle n'aide pas quand :**

- **Votre forfait compte les messages.** Une réponse courte reste un message.
- **La question est minuscule.** L'instruction elle-même est envoyée avec chaque message ; sur une question d'une ligne, elle peut coûter plus qu'elle n'économise. C'est pour cela qu'existe la version Lite, et que le test compte le coût de l'instruction elle-même.
- **Vous voulez de la profondeur.** Écrivez « plus » ou « explique » et l'instruction s'efface.

Chaque entreprise décide comment l'usage est compté, et les règles changent souvent. Personne en dehors de ces entreprises ne peut promettre un nombre exact de messages en plus.

## Mesuré, pas affirmé

Le test pose les mêmes questions de trois façons, sans instruction, avec Lite et avec Complète, et mesure :

- **La longueur des réponses**, en mots, et en tokens API quand ils sont disponibles.
- **Le coût de l'instruction elle-même**, compté dans le total traité.
- **Des conversations de 4 à 5 messages** avec des demandes de modification, pour mesurer le contexte cumulé.
- **Les faits conservés :** chaque réponse doit contenir ce qu'elle doit contenir, avertissements de sécurité compris. Un fait manquant compte comme un échec, car l'utilisateur devrait reposer la question.

Les scénarios couvrent des tâches quotidiennes en français, anglais et arabe ; tous sont dans [`bench/prompts.json`](bench/prompts.json).

<!-- RESULTS:START -->
**Premiers résultats, 2026-12-20.** Testé sur les modèles suivants : GPT-6.3 Astra au niveau maximum, en conversation et dans Codex ; Claude Opus 5.5 et Claude Fable 5.2 au niveau élève, en conversation et dans Claude Code ; et Gemini Helium au niveau max. Sur ChatGPT (GPT-6.3 Astra, maximum ; 20 questions simples) : Lite 79 % et Full 69 % de la longueur sans instruction, faits requis conservés 20/20. Sur Claude (Claude Opus 5.5 et Claude Fable 5.2, élève ; conversation de 5 messages avec modifications) : Lite 61 % et Full 60 % de la longueur des réponses, contexte cumulé traité, instruction incluse, 77 % et 87 %. La plus grande économie vient des modifications, car sans instruction le modèle renvoyait tout le texte. Sur les questions courtes, l'instruction elle-même peut coûter plus qu'elle n'économise. Petit échantillon, un seul passage par variante ; détails et réponses brutes dans `bench/manual-chatgpt/` et `bench/manual-claude/`, tableau complet dans le README anglais.
<!-- RESULTS:END -->

### Lancez-le vous-même

Avec une clé API (seule la bibliothèque standard de Python est nécessaire) :

```bash
export ANTHROPIC_API_KEY=...   # ou OPENAI_API_KEY / GEMINI_API_KEY
python3 bench/run.py --provider anthropic --model <model-name> --runs 3
```

Sans clé, directement depuis l'application que vous utilisez chaque jour :

```bash
python3 bench/run.py --provider manual --init-manual   # crée des fichiers vides et un HOW-TO
# collez les réponses de l'application dans bench/manual/ (les fichiers vides sont ignorés)
python3 bench/run.py --provider manual --label "ChatGPT app"
```

Les résultats sont enregistrés dans `results/` avec toutes les réponses brutes, pour que chacun puisse vérifier. Ajoutez `--update-readme` pour écrire le tableau ci-dessus.

Les applications ajoutent leurs propres instructions cachées : leurs résultats peuvent différer de ceux de l'API. C'est pourquoi le test peut aussi porter sur des réponses recueillies dans les applications elles-mêmes.

## Plus

- **[8 habitudes](HABITS.md)** pour réduire le gaspillage de votre côté : nouveau sujet, nouvelle conversation ; modifier au lieu de corriger ; demander seulement la partie utile.
- **Nouveau départ :** une note de passage de moins de 150 mots avec l'objectif, les faits confirmés, les options écartées et la prochaine étape. [Ici](instructions/fr.md).

## Contribuer

- Vous avez lancé le test sur un autre modèle ou une autre application ? Ouvrez une pull request avec votre fichier de `results/`.
- Vous avez trouvé une formulation qui économise plus sans perdre d'informations ? Ouvrez une issue avec les réponses avant/après.
- Les traductions dans d'autres langues sont bienvenues.

## Licence

MIT
