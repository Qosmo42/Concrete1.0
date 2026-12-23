// Metadata of the 3D lab models (no three.js here, so the page can list them cheaply).
// `lesson` is the slug of the related built-in lesson; the page resolves it to a link.
export const MODELS = [
  {
    id: 'cell', unit: 1, title: 'Cellule animale', lesson: 'l1-glycolyse-respiration',
    hint: 'Cliquez sur un organite pour l’identifier. Faites tourner la cellule (coupe partielle).',
    parts: {
      membrane: ['Membrane plasmique', 'Bicouche lipidique qui délimite la cellule et contrôle les échanges.'],
      hyaloplasme: ['Hyaloplasme', 'Milieu liquide du cytoplasme : siège de la glycolyse et de la fermentation.'],
      noyau: ['Noyau', 'Contient l’ADN (chromatine) : siège de la réplication et de la transcription.'],
      nucleole: ['Nucléole', 'Zone du noyau où sont fabriqués les ARN ribosomiques.'],
      mitochondrie: ['Mitochondrie', 'Siège du cycle de Krebs (matrice) et de la chaîne respiratoire (crêtes) : produit l’essentiel de l’ATP en aérobiose.'],
      reg: ['Réticulum endoplasmique granuleux', 'Membranes couvertes de ribosomes : synthèse des protéines destinées à être sécrétées (ex. anticorps des plasmocytes).'],
      golgi: ['Appareil de Golgi', 'Modifie, trie et emballe les protéines dans des vésicules.'],
      ribosome: ['Ribosomes', 'Lieu de la traduction de l’ARNm en protéine.'],
      vesicule: ['Vésicules / lysosomes', 'Transport et digestion intracellulaire (les lysosomes interviennent dans la phagocytose).'],
    },
  },
  {
    id: 'mito', unit: 1, title: 'Mitochondrie', lesson: 'l1-glycolyse-respiration',
    hint: 'Coupe longitudinale. Cliquez sur une structure pour voir son rôle dans la respiration.',
    parts: {
      externe: ['Membrane externe', 'Lisse et perméable aux petites molécules (le pyruvate y entre).'],
      interne: ['Membrane interne (crêtes)', 'Repliée en crêtes : porte la chaîne respiratoire et les ATP synthases. Le O₂ y est réduit en H₂O.'],
      matrice: ['Matrice', 'Siège de la décarboxylation oxydative du pyruvate et du cycle de Krebs (production de CO₂, NADH,H⁺, FADH₂).'],
      atpsynthase: ['ATP synthases (sphères pédonculées)', 'Le retour des protons H⁺ vers la matrice à travers elles produit l’ATP : phosphorylation oxydative.'],
      espace: ['Espace intermembranaire', 'Les protons H⁺ y sont pompés par la chaîne respiratoire, créant un gradient.'],
    },
  },
  {
    id: 'sarcomere', unit: 1, title: 'Sarcomère et contraction', lesson: 'l3-structure-contraction', control: 'contraction',
    hint: 'Faites glisser le curseur pour contracter le sarcomère : observez quelles bandes raccourcissent.',
    parts: {
      z: ['Strie Z', 'Délimite le sarcomère ; les filaments d’actine y sont fixés.'],
      actine: ['Filaments fins d’actine', 'Glissent vers le centre du sarcomère pendant la contraction, sans changer de longueur.'],
      myosine: ['Filaments épais de myosine', 'Leurs têtes (activité ATPase) tirent l’actine. Ils forment la bande A, de longueur constante.'],
      tetes: ['Têtes de myosine', 'Se fixent sur l’actine en présence de Ca²⁺, pivotent, puis se détachent grâce à l’ATP.'],
    },
  },
  {
    id: 'dna', unit: 2, title: 'Double hélice d’ADN', lesson: 'l5-adn-support',
    hint: 'Survolez une paire de bases pour l’identifier. Couleurs : A vert, T orange, G cyan, C indigo.',
    parts: {},
  },
  {
    id: 'synthesis', unit: 2, title: 'Synthèse des protéines', lesson: 'l8-synthese-proteines', control: 'steps',
    hint: 'Avancez étape par étape : le ribosome lit l’ARNm codon par codon et la chaîne d’acides aminés s’allonge.',
    steps: ['Initiation : le ribosome se place sur le codon AUG', 'Élongation : 2ᵉ acide aminé', 'Élongation : 3ᵉ acide aminé', 'Élongation : 4ᵉ acide aminé', 'Élongation : 5ᵉ acide aminé', 'Terminaison : codon stop, le polypeptide est libéré'],
    parts: {
      arnm: ['ARN messager', 'Copie du gène, lue codon par codon (3 nucléotides) de 5’ vers 3’.'],
      ribosome: ['Ribosome', 'Deux sous-unités ; il se déplace le long de l’ARNm et catalyse les liaisons peptidiques.'],
      arnt: ['ARN de transfert', 'Apporte l’acide aminé ; son anticodon s’apparie au codon de l’ARNm.'],
      chaine: ['Chaîne polypeptidique', 'Acides aminés reliés par des liaisons peptidiques, dans l’ordre dicté par les codons.'],
    },
  },
  {
    id: 'meiosis', unit: 3, title: 'Méiose (2n = 4)', lesson: 'l10-meiose-brassage', control: 'steps',
    hint: 'Suivez deux paires de chromosomes homologues (paternel en bleu, maternel en orange) au fil des phases.',
    steps: ['Interphase (après réplication) : chromosomes à 2 chromatides', 'Prophase I : appariement des homologues et crossing-over', 'Métaphase I : bivalents sur la plaque équatoriale', 'Anaphase I : séparation des homologues (brassage interchromosomique)', 'Métaphase II : n = 2 chromosomes par cellule', 'Anaphase II : séparation des chromatides sœurs', 'Fin : 4 gamètes haploïdes, génétiquement différents'],
    parts: {
      paternel: ['Chromosome d’origine paternelle', 'Un des deux homologues de chaque paire.'],
      maternel: ['Chromosome d’origine maternelle', 'Porte les mêmes gènes que son homologue paternel, avec des allèles éventuellement différents.'],
      chiasma: ['Crossing-over', 'Échange de segments entre chromatides homologues en prophase I : brassage intrachromosomique.'],
    },
  },
  {
    id: 'immunity', unit: 5, title: 'Anticorps et complexe immun', lesson: 'l21-reponse-humorale', control: 'toggle', toggleLabel: 'Former le complexe immun',
    hint: 'Cliquez sur une partie de l’anticorps ; lancez la formation du complexe immun.',
    parts: {
      lourde: ['Chaînes lourdes', 'Deux chaînes longues formant le pied et une partie des bras du Y.'],
      legere: ['Chaînes légères', 'Deux chaînes courtes, sur les bras du Y.'],
      variable: ['Régions variables (sites de fixation)', 'Extrémités des bras : leur forme est complémentaire du déterminant antigénique. Deux sites par anticorps.'],
      constante: ['Région constante', 'Se fixe sur les récepteurs des macrophages, ce qui facilite la phagocytose du complexe immun.'],
      antigene: ['Antigène et déterminants antigéniques', 'Les épitopes (pointes) sont reconnus spécifiquement par les sites de l’anticorps.'],
    },
  },
  {
    id: 'subduction', unit: 6, title: 'Zone de subduction', lesson: 'l25-subduction-obduction-collision', control: 'toggle', toggleLabel: 'Afficher les foyers des séismes',
    hint: 'Coupe stylisée type Andes. Affichez les foyers sismiques pour voir le plan de Wadati-Benioff.',
    parts: {
      oceanique: ['Lithosphère océanique', 'Plus dense, elle plonge sous la plaque continentale.'],
      continentale: ['Lithosphère continentale', 'Peu dense, elle ne plonge pas ; elle s’épaissit et porte la chaîne de montagnes.'],
      asthenosphere: ['Asthénosphère', 'Manteau ductile sur lequel se déplacent les plaques.'],
      fosse: ['Fosse océanique', 'Dépression profonde où la plaque océanique commence à plonger.'],
      volcan: ['Arc volcanique', 'Volcanisme andésitique explosif, alimenté par la fusion partielle du manteau hydraté.'],
      seismes: ['Foyers sismiques', 'De plus en plus profonds vers le continent : ils dessinent le plan de Wadati-Benioff.'],
      prisme: ['Prisme d’accrétion', 'Sédiments raclés et plissés au front de la plaque chevauchante.'],
    },
  },
]

// Sarcomere geometry in µm (same values as the exercise of the library): actin filaments are
// 0.9 µm from each Z line, the A band (myosin) is 1.6 µm. Contraction only moves filaments.
export const ACTIN = 0.9
export const A_BAND = 1.6
export function sarcomere(c) {
  const s = 2.4 - 0.5 * c
  return { s, a: A_BAND, i: s - A_BAND, h: Math.max(s - 2 * ACTIN, 0) }
}
