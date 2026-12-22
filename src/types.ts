export type View = 'dashboard' | 'projects' | 'generator' | 'grid' | 'library' | 'pattern';
export type Category = 'Accessoire' | 'Vêtement' | 'Maison' | 'Amigurumi';
export type Difficulty = 'Débutant' | 'Intermédiaire' | 'Avancé';
export type StitchCategory = 'Bases' | 'Texturés' | 'Ajourés' | 'Relief';
export type YarnWeight = 'fin' | 'sport' | 'dk' | 'worsted' | 'gros';
export type ProjectStatus = 'En cours' | 'Terminé' | 'À commencer';
export type GridShape = 'linear' | 'circle';

export interface Stitch {
  id: string;
  name: string;
  abbreviation: string;
  category: StitchCategory;
  difficulty: Difficulty;
  symbol: string;
  color: string;
  shortDescription: string;
  description: string;
  steps: string[];
  tips: string[];
  multiple: number;
  offset: number;
  yarnUsageCm: number;
  turningChains: number;
  setupInstruction: string;
  repeatRows: string[];
}

export interface PatternTemplate {
  id: string;
  name: string;
  category: Category;
  description: string;
  width: number;
  height: number;
  widthLabel: string;
  heightLabel: string;
  stitchId: string;
  difficulty: Difficulty;
  hookSize: number;
  yarnWeight: YarnWeight;
}

export interface GeneratorInput {
  name: string;
  templateId: string;
  shape: GridShape;
  width: number;
  height: number;
  stitchId: string;
  hookSize: number;
  yarnWeight: YarnWeight;
  yarnColor: string;
  gaugeStitches: number;
  gaugeRows: number;
  difficulty: Difficulty;
  margin: number;
  skeinMeters: number;
  border: boolean;
  notes: string;
}

export interface PatternStep {
  title: string;
  lines: string[];
}

export interface GeneratedPattern {
  templateId: string;
  /** Les patrons sauvegardés avant les schémas visuels restent linéaires. */
  shape?: GridShape;
  templateName: string;
  category: Category;
  width: number;
  height: number;
  stitchId: string;
  stitchName: string;
  hookSize: number;
  yarnWeight: YarnWeight;
  yarnColor: string;
  gaugeStitches: number;
  gaugeRows: number;
  stitchCount: number;
  rowCount: number;
  startingChain: number;
  yarnMeters: number;
  skeinCount: number;
  margin: number;
  border: boolean;
  difficulty: Difficulty;
  notes: string;
  steps: PatternStep[];
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  templateId: string;
  category: Category;
  difficulty: Difficulty;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  currentRow: number;
  totalRows: number;
  color: string;
  hookSize: number;
  stitchId: string;
  notes: string;
  pattern: GeneratedPattern;
}

export interface GridCell {
  color: string;
  stitchId: string;
}

export interface GridPattern {
  id: string;
  name: string;
  width: number;
  height: number;
  cells: Record<string, GridCell>;
  createdAt: string;
  updatedAt: string;
  /** Les grilles créées avant ce champ restent des grilles linéaires. */
  shape?: GridShape;
  circleBase?: number;
  circleIncrease?: number;
}

export interface AppData {
  projects: Project[];
  grids: GridPattern[];
  favoriteStitches: string[];
  guidedMode: boolean;
}
