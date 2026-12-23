// Interactive resources other than the 3D models, with the programme chapter they belong to.
// Keep in sync with backend/resources.py (the backend tells chapter pages which ids exist).
export const ANIMATIONS = [
  { id: 'replication', title: 'Réplication semi-conservative de l’ADN', chapter: 'c3-notion-information-genetique' },
  { id: 'traduction', title: 'Traduction de l’ARNm en protéine', chapter: 'c4-expression-information-genetique' },
  { id: 'meiose', title: 'La méiose (2n = 4)', chapter: 'c6-meiose-fecondation' },
  { id: 'phagocytose', title: 'Les étapes de la phagocytose', chapter: 'c13-moyens-defense' },
  { id: 'subduction', title: 'Fonctionnement d’une zone de subduction', chapter: 'c15-chaines-recentes' },
]
export const DIAGRAMS = [
  { id: 'mitochondrie', title: 'Ultrastructure de la mitochondrie', chapter: 'c1-liberation-energie' },
  { id: 'sarcomere', title: 'Le sarcomère', chapter: 'c2-muscle' },
  { id: 'adn', title: 'Structure de l’ADN', chapter: 'c3-notion-information-genetique' },
  { id: 'anticorps', title: 'Structure d’un anticorps', chapter: 'c13-moyens-defense' },
  { id: 'subduction', title: 'Coupe d’une zone de subduction', chapter: 'c15-chaines-recentes' },
]
export const LABS = [
  { id: 'respiration', title: 'Mitochondries isolées et consommation d’O₂', chapter: 'c1-liberation-energie' },
  { id: 'croisements', title: 'Croisements et test du χ²', chapter: 'c7-lois-statistiques' },
  { id: 'populations', title: 'Hardy-Weinberg, sélection et dérive', chapter: 'c9-hardy-weinberg' },
]
export const titleOf = (list, id) => list.find((x) => x.id === id)?.title || id
