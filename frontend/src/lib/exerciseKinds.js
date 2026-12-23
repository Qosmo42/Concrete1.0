/** Exercise kinds stored by the backend (Exercise.KINDS) and their labels. */
export const EXERCISE_KINDS = [
  { id: 'bac', label: 'Type BAC', hint: 'Problème complet comme à l’examen national' },
  { id: 'application', label: 'Application', hint: 'Application directe du cours' },
  { id: 'graphique', label: 'Graphique / mesures', hint: 'Lire et interpréter un graphique ou un tableau' },
  { id: 'document', label: 'Analyse de documents', hint: 'Analyser, comparer, conclure' },
  { id: 'schema', label: 'Schéma', hint: 'Compléter ou légender un schéma' },
]
export const kindLabel = (id) => EXERCISE_KINDS.find((k) => k.id === id)?.label || id
