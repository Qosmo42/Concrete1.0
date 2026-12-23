// Méthodologie de rédaction (SVT, BAC marocain). Contenu rédigé pour l'application : conseils de
// méthode généraux, pas un document officiel.
export const METHOD_VERBS = [
  { verb: 'Décrire', means: 'Dire ce que l’on voit, sans expliquer : évolution d’une courbe par phases, avec les valeurs chiffrées et les unités.',
    example: 'De 0 à 2 min, la concentration en O₂ reste stable à 8 mg/L, puis elle diminue jusqu’à 3 mg/L à 6 min.', trap: 'Expliquer « pourquoi » : ce n’est pas demandé.' },
  { verb: 'Comparer', means: 'Mettre deux résultats côte à côte : ressemblances ET différences, avec des valeurs.',
    example: 'En aérobiose, la production d’ATP est d’environ 36 ATP par glucose, contre 2 en anaérobiose.', trap: 'Décrire chaque document séparément sans les relier.' },
  { verb: 'Analyser', means: 'Décrire de façon organisée (phases, valeurs) puis dégager ce que montrent les données.',
    example: 'Le tracé montre trois phases… On en déduit que la consommation de glucose dépend de la présence d’O₂.', trap: 'Recopier le document.' },
  { verb: 'Interpréter', means: 'Expliquer les résultats avec vos connaissances : relier l’observation au mécanisme biologique.',
    example: 'La baisse de l’O₂ s’explique par la respiration : l’O₂ est l’accepteur final d’électrons dans la mitochondrie.', trap: 'Redécrire la courbe au lieu d’expliquer.' },
  { verb: 'Déduire', means: 'Tirer une conclusion logique directement à partir des données (« donc… »).',
    example: 'Les F1 sont tous [b+ vg+], donc b+ est dominant sur b et vg+ sur vg.', trap: 'Donner une conclusion sans montrer de quel résultat elle vient.' },
  { verb: 'Justifier', means: 'Donner l’argument précis (une donnée du document ou une connaissance) qui prouve la réponse.',
    example: 'Les gènes sont liés car on obtient deux phénotypes parentaux majoritaires (≈ 41 %) et deux recombinés minoritaires (≈ 9 %).', trap: 'Répondre sans argument.' },
  { verb: 'Expliquer', means: 'Donner les mécanismes, étape par étape, dans un ordre logique.',
    example: 'Le Ca²⁺ libéré se fixe sur la troponine, ce qui libère les sites de fixation de la myosine sur l’actine…', trap: 'Liste de mots sans lien logique.' },
  { verb: 'Montrer que', means: 'La conclusion est donnée : il faut construire le raisonnement qui y mène, à partir des documents.',
    example: 'Montrez que la mutation est faux-sens : comparer les codons, puis les acides aminés.', trap: 'Recopier la conclusion sans démonstration.' },
  { verb: 'Formuler une hypothèse', means: 'Proposer une explication possible, vérifiable, au conditionnel.',
    example: 'Le gène responsable de la maladie serait porté par le chromosome X.', trap: 'Affirmer comme une certitude.' },
  { verb: 'Schématiser', means: 'Schéma simple, au crayon, avec titre, légendes reliées par des traits horizontaux, et échelle si besoin.',
    example: 'Schéma d’un sarcomère contracté avec bandes A, I et zone H légendées.', trap: 'Oublier le titre ou dessiner trop petit.' },
  { verb: 'Écrire l’échiquier / interpréter chromosomiquement', means: 'Phénotypes et génotypes des parents, gamètes avec leurs proportions, échiquier, résultats théoriques comparés aux résultats observés.',
    example: 'P : [b+ vg+] b+vg+//b vg × [b vg] b vg//b vg ; gamètes… ; échiquier ; 41 % / 41 % / 9 % / 9 %.', trap: 'Oublier les proportions des gamètes ou la comparaison finale.' },
  { verb: 'Calculer', means: 'Écrire la formule, remplacer par les valeurs, donner le résultat avec son unité et l’arrondi demandé.',
    example: 'q = √(1/10 000) = 0,01.', trap: 'Donner un nombre seul, sans formule ni unité.' },
]

export const EXAM_DEFAULT = {
  minutes: 180,
  parts: [
    { name: 'Restitution des connaissances', points: 5 },
    { name: 'Exercice 1', points: 5 },
    { name: 'Exercice 2', points: 5 },
    { name: 'Exercice 3', points: 5 },
  ],
}
