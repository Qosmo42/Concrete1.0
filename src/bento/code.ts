import { DEFAULT_LIGHT, type Light } from '@/light/rim-light';

import { COLUMNS, ROWS, type Board, type Words } from './boards';

const percent = (part: number) => `${+(part * 100).toFixed(2)}%`;

/** Only what differs from the component's own defaults. */
const lightCode = (light: Light) =>
  `{ ${(Object.keys(DEFAULT_LIGHT) as (keyof Light)[])
    .filter((key) => light[key] !== DEFAULT_LIGHT[key])
    .map((key) => `${key}: ${typeof light[key] === 'string' ? `'${light[key]}'` : light[key]}`)
    .join(', ')} }`;

const wordsCode = ({ text, size = 2, note, button, place, drop }: Words) =>
  text
    ? `, text: '${text}', size: ${size}${note ? `, note: '${note}'` : ''}${button ? `, button: '${button}'` : ''}${place === 'corner' ? ', corner: true' : ''}${drop ? `, drop: ${drop}` : ''}`
    : '';

/** A whole board as one React file that uses the site's component. */
export function boardCode(board: Board): string {
  const spoken = board.tiles.some(({ words }) => words?.text);
  const noted = board.tiles.some(({ words }) => words?.note);
  const pressed = board.tiles.some(({ words }) => words?.button);
  const cornered = board.tiles.some(({ words }) => words?.place === 'corner');
  const dropped = board.tiles.some(({ words }) => words?.text && words.drop);
  const area = ([x, y, w, h]: number[]) => `'${y + 1} / ${x + 1} / span ${h} / span ${w}'`;

  if (board.whole)
    return `import { RimLight } from './rim-light';

/** One light behind the whole grid. Each tile is a window onto its own part of it. Column, row, width, height. */
const tiles = [
${board.tiles.map(({ at }) => `  [${at.join(', ')}],`).join('\n')}
];

export function Bento() {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplate: 'repeat(${ROWS}, minmax(0, 1fr)) / repeat(${COLUMNS}, minmax(0, 1fr))',
        aspectRatio: '4 / 3',
      }}
    >
      {tiles.map(([x, y, w, h]) => (
        <div
          key={\`\${x} \${y}\`}
          style={{
            gridArea: \`\${y + 1} / \${x + 1} / span \${h} / span \${w}\`,
            position: 'relative',
            clipPath: 'inset(6px round 24px)',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: \`\${(-x / w) * 100}%\`,
              top: \`\${(-y / h) * 100}%\`,
              width: \`\${(${COLUMNS} / w) * 100}%\`,
              height: \`\${(${ROWS} / h) * 100}%\`,
            }}
          >
            <RimLight {...light} />
          </div>
        </div>
      ))}
    </div>
  );
}

const light = ${lightCode(board.whole)} as const;
`;

  return `import { RimLight, type Light } from './rim-light';

type Tile = {
  area: string;
  light: Partial<Light>;${spoken ? "\n  text?: string;\n  /** In hundredths of the grid's width. */\n  size?: number;" : ''}${noted ? '\n  note?: string;' : ''}${pressed ? '\n  button?: string;' : ''}${cornered ? '\n  corner?: boolean;' : ''}${dropped ? '\n  drop?: number;' : ''}
};

const tiles: Tile[] = [
${board.tiles.map(({ at, light, words }) => `  { area: ${area(at)}, light: ${lightCode(light)}${words ? wordsCode(words) : ''} },`).join('\n')}
];

${
  pressed
    ? `const button = {
  padding: '0.85cqw 1.5cqw',
  border: 0,
  borderRadius: '0.95cqw',
  background: '#f2f2f2',
  color: '#121212',
  font: 'inherit',
  fontSize: '1.25cqw',
  fontWeight: 500,
};

`
    : ''
}export function Bento() {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplate: 'repeat(${ROWS}, minmax(0, 1fr)) / repeat(${COLUMNS}, minmax(0, 1fr))',
        gap: '${percent(0.0095)}',
        aspectRatio: '4 / 3',${spoken ? "\n        containerType: 'inline-size'," : ''}
      }}
    >
      {tiles.map((tile) => (
        <div
          key={tile.area}
          style={{ gridArea: tile.area, position: 'relative', overflow: 'hidden', borderRadius: 24 }}
        >
          <RimLight {...tile.light} />${
            spoken
              ? `
          {tile.text && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                placeContent: ${cornered ? "tile.corner ? 'end start' : 'center'" : "'center'"},${cornered ? "\n                padding: '1.4cqw 1.6cqw'," : ''}
                justifyItems: 'center',
                gap: '1.2cqw',
                color: '#f2f2f2',
                textAlign: 'center',${dropped ? '\n                transform: `translateY(${tile.drop ?? 0}cqw)`,' : ''}
              }}
            >
              <span style={{ fontSize: \`\${tile.size}cqw\`, fontWeight: 500, letterSpacing: '-0.03em', lineHeight: 1.05 }}>
                {tile.text}
              </span>${noted ? "\n              {tile.note && <span style={{ fontSize: '1.3cqw', opacity: 0.65 }}>{tile.note}</span>}" : ''}${pressed ? '\n              {tile.button && (\n                <button type="button" style={button}>\n                  {tile.button}\n                </button>\n              )}' : ''}
            </div>
          )}`
              : ''
          }
        </div>
      ))}
    </div>
  );
}
`;
}
