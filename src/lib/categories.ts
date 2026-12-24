import type { CategoryKey } from '../types';

export interface FieldMeta {
  key: string;
  label: string;
  /** Question template. {name} = player name. */
  q: string;
  /** Reverse template: answer is the player. {value} = fact value. Only for unique identifying facts. */
  reverse?: string;
  /** Usable as a Matching column (Player ↔ X). */
  match?: boolean;
  /** Numeric stat usable in comparisons. */
  stat?: { abbr: string; minGp?: number; lowerIsBetter?: boolean };
  /** Skip auto-card generation (e.g. long freeform). */
  noCard?: boolean;
}
export interface CategoryMeta { key: CategoryKey; n: number; label: string; short: string; deepCut?: boolean; fields: FieldMeta[]; }

const f = (key: string, label: string, q: string, extra: Partial<FieldMeta> = {}): FieldMeta => ({ key, label, q, ...extra });

export const CATEGORIES: CategoryMeta[] = [
  { key: 'basic', n: 1, label: 'Basic Information', short: 'Basics', fields: [
    f('jersey', 'Jersey #', 'What jersey number does {name} wear?', { reverse: 'Who wears #{value} for Duke?', match: true }),
    f('fullName', 'Full name', "What is {name}'s full name?", { noCard: true }),
    f('nickname', 'Nickname', "What is {name}'s nickname?", { reverse: 'Which player goes by the nickname "{value}"?' }),
    f('position', 'Position', 'What position does {name} play?'),
    f('classYear', 'Class year', 'What class year is {name}?'),
    f('height', 'Height', 'How tall is {name} (listed)?', { match: true }),
    f('weight', 'Weight (lb)', 'What is {name}\'s listed weight?'),
    f('dob', 'Birthday', "When is {name}'s birthday?", { reverse: 'Which Blue Devil was born on {value}?' }),
    f('hometown', 'Hometown', "What is {name}'s hometown?", { reverse: 'Which Blue Devil is from {value}?', match: true }),
    f('major', 'Major', "What is {name}'s (intended) major?", { reverse: 'Which player is majoring in {value}?' }),
    f('housing', 'Dorm / housing', 'Where does {name} live on campus?'),
    f('pronunciation', 'Pronunciation', 'How is {name}\'s name pronounced?', { reverse: 'Whose name is pronounced "{value}"?' }),
    f('wingspan', 'Wingspan', "What is {name}'s listed wingspan?", { reverse: 'Which Blue Devil has a {value} wingspan?' }),
  ] },
  { key: 'family', n: 2, label: 'Family and Background', short: 'Family', fields: [
    f('parents', 'Parents', "Who are {name}'s parents?"),
    f('siblings', 'Siblings', "Who are {name}'s siblings?"),
    f('athleticTies', 'Athletic family ties', "What athletic family ties does {name} have?"),
    f('languages', 'Languages', 'What languages does {name} speak?'),
    f('culturalBackground', 'Cultural background', "What is {name}'s cultural background?"),
  ] },
  { key: 'highSchool', n: 3, label: 'High School Career', short: 'High School', fields: [
    f('schools', 'High school(s)', 'Where did {name} play high school / prep basketball?', { reverse: 'Which Blue Devil attended {value}?', match: true }),
    f('championships', 'Championships', 'What championships did {name} win in high school?'),
    f('coaches', 'HS coach(es)', "Who coached {name} in high school?"),
    f('honors', 'HS honors', 'What high school honors did {name} earn (McDonald\'s AA, POY…)?'),
  ] },
  { key: 'recruitment', n: 4, label: 'Recruitment', short: 'Recruiting', fields: [
    f('recruitClass', 'Recruiting class', 'Which recruiting class was {name} part of?'),
    f('stars', 'Star rating', 'What was {name}\'s star rating as a recruit?'),
    f('rsciRank', 'RSCI rank', "What was {name}'s RSCI ranking?"),
    f('rank247', '247Sports rank', "What was {name}'s 247Sports composite rank?"),
    f('espnRank', 'ESPN rank', "What was {name}'s ESPN rank?"),
    f('commitDate', 'Commitment date', 'When did {name} commit to Duke?'),
    f('finalists', 'Finalists / other offers', 'Which other schools were finalists for {name}?'),
    f('recruiter', 'Primary recruiter', "Who was {name}'s primary recruiter on Duke's staff?"),
  ] },
  { key: 'preDuke', n: 5, label: 'Pre-Duke Basketball Career', short: 'Pre-Duke', fields: [
    f('previousColleges', 'Previous college(s)', 'Where did {name} play college basketball before Duke?', { reverse: 'Which Blue Devil transferred from {value}?', match: true }),
    f('previousStats', 'Previous stats', "What were {name}'s stats at his previous school?"),
    f('previousAwards', 'Previous awards', 'What awards did {name} win before Duke?'),
    f('proClub', 'Pro / club team', 'What pro or club team did {name} play for before Duke?', { reverse: 'Which Blue Devil came from {value}?' }),
    f('aau', 'AAU / EYBL', 'What AAU / grassroots program did {name} play for?', { reverse: 'Which player played grassroots for {value}?' }),
    f('nationalTeam', 'National team', 'What national team experience does {name} have?'),
  ] },
  { key: 'role', n: 6, label: 'Current Role at Duke', short: 'Role', fields: [
    f('status', 'Status', 'What is {name}\'s role (starter / rotation / walk-on)?'),
    f('offensiveRole', 'Offensive role', "What is {name}'s primary offensive role?"),
    f('defensiveRole', 'Defensive role', "What is {name}'s primary defensive role?"),
    f('captain', 'Captain', 'Is {name} a team captain?'),
    f('starts', 'Starts', 'How many starts does {name} have this season?'),
  ] },
  { key: 'seasonStats', n: 7, label: 'Season Statistics', short: 'Season Stats', fields: [
    f('gp', 'Games played', 'How many games has {name} played this season?', { stat: { abbr: 'GP' } }),
    f('mpg', 'MPG', "What is {name}'s minutes per game?", { stat: { abbr: 'MPG' } }),
    f('ppg', 'PPG', 'How many points per game does {name} average?', { stat: { abbr: 'PPG' } }),
    f('rpg', 'RPG', 'How many rebounds per game does {name} average?', { stat: { abbr: 'RPG' } }),
    f('apg', 'APG', 'How many assists per game does {name} average?', { stat: { abbr: 'APG' } }),
    f('spg', 'SPG', 'How many steals per game does {name} average?', { stat: { abbr: 'SPG' } }),
    f('bpg', 'BPG', 'How many blocks per game does {name} average?', { stat: { abbr: 'BPG' } }),
    f('topg', 'TOPG', 'How many turnovers per game does {name} average?', { stat: { abbr: 'TOPG', lowerIsBetter: true } }),
    f('fgPct', 'FG%', "What is {name}'s field goal percentage?", { stat: { abbr: 'FG%', minGp: 5 } }),
    f('threePct', '3P%', "What is {name}'s three-point percentage?", { stat: { abbr: '3P%', minGp: 5 } }),
    f('ftPct', 'FT%', "What is {name}'s free throw percentage?", { stat: { abbr: 'FT%', minGp: 5 } }),
    f('astTo', 'A/TO', "What is {name}'s assist-to-turnover ratio?", { stat: { abbr: 'A/TO', minGp: 5 } }),
    f('fgMadeAtt', 'FGM-FGA', "What are {name}'s total FGM-FGA?"),
    f('threeMadeAtt', '3PM-3PA', "What are {name}'s total 3PM-3PA?"),
    f('ftMadeAtt', 'FTM-FTA', "What are {name}'s total FTM-FTA?"),
  ] },
  { key: 'gameLog', n: 8, label: 'Game-by-Game Statistics', short: 'Game Log', fields: [
    f('notableGames', 'Notable games', 'Name a notable 2026–27 game for {name}.'),
  ] },
  { key: 'highs', n: 9, label: 'Career and Season Highs', short: 'Highs', fields: [
    f('points', 'Points high', "What is {name}'s season-high in points (and vs. whom)?"),
    f('rebounds', 'Rebounds high', "What is {name}'s season-high in rebounds?"),
    f('assists', 'Assists high', "What is {name}'s season-high in assists?"),
    f('blocks', 'Blocks high', "What is {name}'s season-high in blocks?"),
    f('steals', 'Steals high', "What is {name}'s season-high in steals?"),
    f('threes', '3PM high', "What is {name}'s season-high in made threes?"),
    f('minutes', 'Minutes high', "What is {name}'s season-high in minutes?"),
  ] },
  { key: 'milestones', n: 10, label: 'Milestones and Firsts', short: 'Milestones', fields: [
    f('firstStart', 'First Duke start', "When was {name}'s first Duke start?"),
    f('firstPoints', 'First Duke points', "When did {name} score his first Duke points?"),
    f('firstDoubleDouble', 'First double-double', "When was {name}'s first Duke double-double?"),
    f('careerPoints1000', '1,000th career point', 'When did {name} score his 1,000th career point?'),
    f('other', 'Other milestones', 'Name another milestone for {name}.'),
  ] },
  { key: 'awards', n: 11, label: 'Awards and Recognition', short: 'Awards', fields: [
    f('accWeekly', 'ACC weekly honors', 'What ACC weekly honors has {name} earned?'),
    f('watchLists', 'Watch lists', 'Which preseason watch lists is {name} on?'),
    f('allAcc', 'All-ACC', 'What All-ACC honors has {name} received?'),
    f('other', 'Other awards', 'What other recognition has {name} received?'),
  ] },
  { key: 'availability', n: 12, label: 'Availability', short: 'Availability', fields: [
    f('status', 'Current status', "What is {name}'s current injury status?"),
    f('injuryHistory', 'Injury history', "What is {name}'s injury history?"),
    f('gamesMissed', 'Games missed', 'Which games has {name} missed?'),
    f('redshirt', 'Redshirt', 'What is {name}\'s redshirt status?'),
  ] },
  { key: 'podcast', n: 13, label: 'Brotherhood Podcast', short: 'Podcast', deepCut: true, fields: [
    f('appearances', 'Episode appearances', 'Which Brotherhood Podcast episodes has {name} appeared on?'),
    f('cohosts', 'Co-hosts', "Who co-hosted {name}'s Brotherhood Podcast episode?"),
    f('stories', 'Notable stories', 'What notable story did {name} tell on the Brotherhood Podcast?'),
    f('quotes', 'Quotes', 'What did {name} say on the Brotherhood Podcast?'),
    f('insideJokes', 'Inside jokes', 'What inside joke involves {name} on the podcast?'),
  ] },
  { key: 'bluePlanet', n: 14, label: 'Duke Blue Planet', short: 'Blue Planet', deepCut: true, fields: [
    f('features', 'Video features', 'Which Duke Blue Planet features spotlight {name}?'),
    f('micdUp', "Mic'd-up moments", "What happened when {name} was mic'd up?"),
    f('offCourt', 'Off the Court trivia', 'What off-the-court trivia did Blue Planet reveal about {name}?'),
  ] },
  { key: 'social', n: 15, label: 'Social Media', short: 'Social', deepCut: true, fields: [
    f('instagram', 'Instagram', "What is {name}'s Instagram handle?", { reverse: 'Whose Instagram handle is {value}?' }),
    f('x', 'X / Twitter', "What is {name}'s X handle?", { reverse: 'Whose X handle is {value}?' }),
    f('tiktok', 'TikTok', "What is {name}'s TikTok handle?"),
    f('viralPosts', 'Viral posts', 'What viral post did {name} make?'),
    f('bio', 'Bio / captions', "What's in {name}'s social bio?"),
  ] },
  { key: 'nil', n: 16, label: 'NIL and Endorsements', short: 'NIL', deepCut: true, fields: [
    f('deals', 'Brand deals', 'What NIL brand deals does {name} have?'),
    f('apparel', 'Shoe / apparel', "What shoe/apparel partnership does {name} have?"),
    f('campaigns', 'Campaigns', 'What notable NIL campaign has {name} appeared in?'),
  ] },
  { key: 'preferences', n: 17, label: 'Personal Preferences', short: 'Preferences', deepCut: true, fields: [
    f('food', 'Favorite food', "What is {name}'s favorite food?", { reverse: 'Whose favorite food is {value}?' }),
    f('music', 'Favorite music/artist', "Who is {name}'s favorite artist?", { reverse: 'Whose favorite artist is {value}?' }),
    f('movieTv', 'Favorite movie/TV', "What is {name}'s favorite movie or TV show?", { reverse: 'Whose favorite movie/show is {value}?' }),
    f('nbaPlayer', 'Favorite NBA player', "Who is {name}'s favorite NBA player?", { reverse: 'Whose favorite NBA player is {value}?' }),
    f('nbaTeam', 'Favorite NBA team', "What is {name}'s favorite NBA team?"),
    f('pregameRitual', 'Pregame ritual', "What is {name}'s pregame ritual?"),
    f('hiddenTalent', 'Hidden talent', "What is {name}'s hidden talent?", { reverse: 'Whose hidden talent is {value}?' }),
    f('cameronMoment', 'Favorite Cameron moment', "What is {name}'s favorite Cameron moment?"),
  ] },
  { key: 'interviews', n: 18, label: 'Interviews and Media', short: 'Interviews', deepCut: true, fields: [
    f('pressQuotes', 'Press conference quotes', "What's a notable press-conference quote from {name}?", { reverse: 'Who said: "{value}"?' }),
    f('mediaDay', 'ACC Media Day', 'What did {name} say at ACC Media Day?'),
    f('features', 'Feature articles', 'Which feature articles were written about {name}?'),
  ] },
];

export const CATEGORY_BY_KEY = Object.fromEntries(CATEGORIES.map((c) => [c.key, c])) as Record<CategoryKey, CategoryMeta>;
export const DEEP_CUT_KEYS = CATEGORIES.filter((c) => c.deepCut).map((c) => c.key);

/** Labels for non-player card categories. */
export const EXTRA_CATEGORY_LABELS: Record<string, string> = {
  games: 'Games & Box Scores', staff: 'Coaching Staff', team: 'Team / Season', media: 'Media Library',
};
export function categoryLabel(key: string): string {
  return (CATEGORY_BY_KEY as Record<string, CategoryMeta>)[key]?.label ?? EXTRA_CATEGORY_LABELS[key] ?? key;
}

export const STAFF_FIELD_LABELS: Record<string, string> = {
  season: 'Season', almaMater: 'Alma mater', playingCareer: 'Playing career', hometown: 'Hometown',
  predecessor: 'Predecessor', record: 'Record at Duke', funFact: 'Fun fact', previousJob: 'Previous job',
  dob: 'Birthday', awards: 'Awards', family: 'Family', proCareer: 'Pro career', contract: 'Contract', community: 'Community', title: 'Official title', hired: 'Hired',
};
