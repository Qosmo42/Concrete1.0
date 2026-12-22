import { getStitch } from '../data/stitches';
import { getTemplate } from '../data/templates';
import type { GeneratedPattern, GeneratorInput, Project, YarnWeight } from '../types';
import { createId, yarnWeightLabel } from './utils';

const weightFactors: Record<YarnWeight, number> = {
  fin: 0.65,
  sport: 0.8,
  dk: 1,
  worsted: 1.2,
  gros: 1.5,
};

const defaultSkeinMeters: Record<YarnWeight, number> = {
  fin: 400,
  sport: 300,
  dk: 200,
  worsted: 150,
  gros: 100,
};

const defaultNames: Record<string, string> = {
  echarpe: 'Mon écharpe douce',
  bonnet: 'Mon bonnet côtes',
  sac: 'Mon sac granny',
  'tour-de-cou': 'Mon tour de cou ajouré',
  couverture: 'Ma couverture couleur',
  coussin: 'Ma housse texturée',
  pull: 'Mon pull droit',
  gilet: 'Mon gilet ajouré',
  amigurumi: 'Mon premier amigurumi',
};

export function createGeneratorInput(templateId = 'echarpe', stitchId?: string): GeneratorInput {
  const template = getTemplate(templateId);
  return {
    name: defaultNames[template.id] ?? `Mon projet ${template.name.toLowerCase()}`,
    templateId: template.id,
    shape: 'linear',
    width: template.width,
    height: template.height,
    stitchId: stitchId ?? template.stitchId,
    hookSize: template.hookSize,
    yarnWeight: template.yarnWeight,
    yarnColor: '#9b6b9f',
    gaugeStitches: template.category === 'Vêtement' ? 16 : 14,
    gaugeRows: template.category === 'Vêtement' ? 18 : 16,
    difficulty: template.difficulty,
    margin: 15,
    skeinMeters: defaultSkeinMeters[template.yarnWeight],
    border: template.id !== 'amigurumi',
    notes: '',
  };
}

function assertPositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} doit être un nombre supérieur à zéro.`);
  }
}

export function calculatePattern(input: GeneratorInput): GeneratedPattern {
  assertPositive(input.width, 'La largeur');
  assertPositive(input.height, 'La hauteur');
  assertPositive(input.gaugeStitches, 'Le nombre de mailles de l’échantillon');
  assertPositive(input.gaugeRows, 'Le nombre de rangs de l’échantillon');
  assertPositive(input.skeinMeters, 'La longueur d’une pelote');
  assertPositive(input.hookSize, 'La taille du crochet');

  const template = getTemplate(input.templateId);
  const stitch = getStitch(input.stitchId);
  const circle = input.shape === 'circle';
  const margin = Math.max(0, Math.min(100, input.margin));
  const rawStitchCount = (input.width / 10) * input.gaugeStitches;
  const roundedBase = Math.max(
    stitch.multiple,
    Math.round(rawStitchCount / stitch.multiple) * stitch.multiple,
  );
  const stitchCount = circle ? Math.max(3, roundedBase + stitch.offset) : roundedBase + stitch.offset;
  const rowCount = Math.max(1, Math.round((input.height / 10) * input.gaugeRows));
  const startingChain = circle ? stitchCount : stitchCount + stitch.turningChains;
  const actualWidth = (stitchCount / input.gaugeStitches) * 10;
  const totalStitches = stitchCount * rowCount;
  const yarnMeters = Math.max(
    1,
    Math.ceil(
      ((totalStitches * stitch.yarnUsageCm * weightFactors[input.yarnWeight]) / 100)
      * (1 + margin / 100),
    ),
  );
  const skeinCount = Math.max(1, Math.ceil(yarnMeters / input.skeinMeters));

  const steps = [
    {
      title: 'Matériel',
      lines: [
        `Fil ${yarnWeightLabel(input.yarnWeight)} : environ ${yarnMeters} m, soit ${skeinCount} pelote${skeinCount > 1 ? 's' : ''} de ${input.skeinMeters} m (estimation marge de ${margin} % comprise).`,
        `Crochet de ${input.hookSize} mm, ou la taille permettant d’obtenir l’échantillon.`,
        'Une aiguille à laine, des marqueurs de mailles, des ciseaux et un mètre ruban.',
      ],
    },
    {
      title: 'Échantillon — étape essentielle',
      lines: [
        `Avec le point ${stitch.name.toLowerCase()}, réalisez un carré d’au moins 12 × 12 cm.`,
        `Vous devez obtenir ${input.gaugeStitches} mailles et ${input.gaugeRows} rangs pour 10 × 10 cm, après blocage si nécessaire.`,
        'Si l’échantillon ne correspond pas, changez de crochet puis recalculez le patron avant de commencer.',
      ],
    },
    {
      title: 'Montage',
      lines: circle ? [
        `Réalisez ${startingChain} mailles en l’air, puis fermez le rond par 1 maille coulée sans torde la chainette.`,
        `Le multiple du point ${stitch.name.toLowerCase()} ajuste la circonférence à environ ${actualWidth.toFixed(1)} cm au lieu de ${input.width} cm.`,
      ] : [
        `Réalisez ${startingChain} mailles en l’air, dont ${stitch.turningChains} ml de tournure, pour obtenir ${stitchCount} mailles utiles.`,
        `Le multiple du point ${stitch.name.toLowerCase()} ajuste la largeur à environ ${actualWidth.toFixed(1)} cm au lieu de ${input.width} cm.`,
      ],
    },
    {
      title: 'Première base',
      lines: circle
        ? ['Placez un marqueur au début du tour pour repérer facilement le sens de lecture.', stitch.setupInstruction]
        : [stitch.setupInstruction],
    },
    {
      title: circle ? `Tours suivants — ${rowCount} tours au total` : `Rangs suivants — ${rowCount} rangs au total`,
      lines: circle ? [
        'Suivez les symboles du schéma visuel : chaque anneau correspond à un tour et se lit dans le sens du crochet.',
        `Conservez ${stitchCount} mailles par tour pour obtenir un tube droit. Les augmentations et diminutions de façonnage ne sont pas calculées automatiquement.`,
        `Continuez jusqu’à obtenir environ ${input.height} cm de haut, soit ${rowCount} tours avec votre échantillon. Mesurez régulièrement l’ouvrage détendu.`,
      ] : [
        ...stitch.repeatRows,
        `Continuez jusqu’à obtenir environ ${input.height} cm de haut, soit ${rowCount} rangs avec votre échantillon. Mesurez régulièrement le tissu détendu.`,
      ],
    },
    {
      title: 'Assemblage et finitions',
      lines: [
        input.border
          ? 'Réalisez une bordure facultative d’un rang de mailles serrées sur les côtés adaptés au modèle.'
          : 'Pour un amigurumi, suivez séparément les augmentations et diminutions du modèle choisi : ce calcul fournit une base de dimensions, pas une forme sphérique.',
        template.category === 'Vêtement'
          ? 'Assemblez les panneaux après avoir vérifié les mesures sur la personne. Les emmanchures et l’encolure demandent des façonnages supplémentaires.'
          : template.category === 'Amigurumi'
            ? 'Rembourrez progressivement, assemblez les pièces et rentrez soigneusement les fils.'
            : 'Rentrez les fils sur l’envers en suivant plusieurs mailles pour éviter qu’ils ne ressortent.',
        'Bloquez délicatement selon les recommandations de la pelote, puis laissez sécher à plat.',
      ],
    },
  ];

  if (input.notes.trim()) {
    steps.push({ title: 'Notes personnelles', lines: [input.notes.trim()] });
  }

  return {
    templateId: template.id,
    shape: circle ? 'circle' : 'linear',
    templateName: template.name,
    category: template.category,
    width: input.width,
    height: input.height,
    stitchId: stitch.id,
    stitchName: stitch.name,
    hookSize: input.hookSize,
    yarnWeight: input.yarnWeight,
    yarnColor: input.yarnColor,
    gaugeStitches: input.gaugeStitches,
    gaugeRows: input.gaugeRows,
    stitchCount,
    rowCount,
    startingChain,
    yarnMeters,
    skeinCount,
    margin,
    border: input.border,
    difficulty: input.difficulty,
    notes: input.notes,
    steps,
    createdAt: new Date().toISOString(),
  };
}

export function createProject(input: GeneratorInput): Project {
  const pattern = calculatePattern(input);
  const now = new Date().toISOString();
  return {
    id: createId('projet'),
    name: input.name.trim() || `Projet ${pattern.templateName.toLowerCase()}`,
    templateId: pattern.templateId,
    category: pattern.category,
    difficulty: pattern.difficulty,
    status: 'À commencer',
    createdAt: now,
    updatedAt: now,
    currentRow: 0,
    totalRows: pattern.rowCount,
    color: input.yarnColor,
    hookSize: input.hookSize,
    stitchId: pattern.stitchId,
    notes: input.notes,
    pattern,
  };
}
