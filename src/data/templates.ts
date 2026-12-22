import type { PatternTemplate } from '../types';

export const templates: PatternTemplate[] = [
  {
    id: 'echarpe', name: 'Écharpe', category: 'Accessoire',
    description: 'Un classique droit, facile à personnaliser en longueur et en texture.',
    width: 24, height: 160, widthLabel: 'Largeur', heightLabel: 'Longueur',
    stitchId: 'point-de-riz', difficulty: 'Débutant', hookSize: 4, yarnWeight: 'dk',
  },
  {
    id: 'bonnet', name: 'Bonnet', category: 'Accessoire',
    description: 'Une base souple en côtes, à coudre ou à travailler en rond selon votre niveau.',
    width: 25, height: 28, widthLabel: 'Largeur à plat', heightLabel: 'Hauteur',
    stitchId: 'cotes', difficulty: 'Débutant', hookSize: 4.5, yarnWeight: 'worsted',
  },
  {
    id: 'sac', name: 'Sac', category: 'Accessoire',
    description: 'Deux panneaux texturés, une anse et une doublure pour un sac unique.',
    width: 30, height: 34, widthLabel: 'Largeur d’un panneau', heightLabel: 'Hauteur',
    stitchId: 'granny', difficulty: 'Intermédiaire', hookSize: 4, yarnWeight: 'dk',
  },
  {
    id: 'tour-de-cou', name: 'Tour de cou', category: 'Accessoire',
    description: 'Un accessoire ajouré et léger, avec une bordure facultative.',
    width: 24, height: 55, widthLabel: 'Largeur', heightLabel: 'Longueur',
    stitchId: 'eventails', difficulty: 'Avancé', hookSize: 4, yarnWeight: 'fin',
  },
  {
    id: 'couverture', name: 'Couverture', category: 'Maison',
    description: 'Un grand panneau modulaire, idéal pour utiliser vos couleurs préférées.',
    width: 100, height: 120, widthLabel: 'Largeur', heightLabel: 'Longueur',
    stitchId: 'granny', difficulty: 'Intermédiaire', hookSize: 5, yarnWeight: 'worsted',
  },
  {
    id: 'coussin', name: 'Housse de coussin', category: 'Maison',
    description: 'Deux carrés assortis avec une finition soignée et une fermeture discrète.',
    width: 40, height: 40, widthLabel: 'Largeur d’une face', heightLabel: 'Hauteur d’une face',
    stitchId: 'point-de-riz', difficulty: 'Débutant', hookSize: 4, yarnWeight: 'dk',
  },
  {
    id: 'pull', name: 'Pull droit', category: 'Vêtement',
    description: 'Une base dos et devant à ajuster après réalisation de l’échantillon.',
    width: 52, height: 60, widthLabel: 'Demi-tour de poitrine', heightLabel: 'Hauteur du dos',
    stitchId: 'bride', difficulty: 'Intermédiaire', hookSize: 4.5, yarnWeight: 'dk',
  },
  {
    id: 'gilet', name: 'Gilet ajouré', category: 'Vêtement',
    description: 'Un modèle ample aux panneaux ajourés, pour les personnes à l’aise avec les motifs complexes.',
    width: 50, height: 58, widthLabel: 'Demi-tour de poitrine', heightLabel: 'Hauteur du dos',
    stitchId: 'eventails', difficulty: 'Avancé', hookSize: 4, yarnWeight: 'fin',
  },
  {
    id: 'amigurumi', name: 'Amigurumi', category: 'Amigurumi',
    description: 'Une base de corps en mailles serrées, à compléter par les augmentations.',
    width: 12, height: 16, widthLabel: 'Circonférence à plat', heightLabel: 'Hauteur du corps',
    stitchId: 'maille-serree', difficulty: 'Débutant', hookSize: 3, yarnWeight: 'sport',
  },
];

export const categories = ['Tous', 'Accessoire', 'Vêtement', 'Maison', 'Amigurumi'] as const;

export function getTemplate(id: string): PatternTemplate {
  return templates.find((template) => template.id === id) ?? templates[0];
}
