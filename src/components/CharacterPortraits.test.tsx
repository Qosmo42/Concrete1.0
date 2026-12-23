import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../game/levels';
import { BirdPortrait, PigPortrait } from './CharacterPortraits';
import { LevelPreviewSvg } from './LevelPreviewSvg';

function collectGradientIdsAndRefs(container: HTMLElement) {
  const ids = Array.from(container.querySelectorAll('defs [id]')).map((el) => el.id);
  const refs = Array.from(container.querySelectorAll('[fill^="url(#"]')).map((el) => {
    const fill = el.getAttribute('fill') ?? '';
    return fill.slice(5, -1);
  });
  return { ids, refs };
}

describe('reusable SVG gradient ID uniqueness', () => {
  it('generates unique gradient IDs for repeated BirdPortrait and PigPortrait instances', () => {
    const { container } = render(
      <div>
        <BirdPortrait type="red" />
        <BirdPortrait type="red" />
        <BirdPortrait type="chuck" />
        <BirdPortrait type="bomb" />
        <BirdPortrait type="blues" />
        <BirdPortrait type="matilda" />
        <BirdPortrait type="terence" />
        <BirdPortrait type="hal" />
        <BirdPortrait type="bubbles" />
        <BirdPortrait type="stella" />
        <BirdPortrait type="silver" />
        <PigPortrait type="scout" />
        <PigPortrait type="scout" />
        <PigPortrait type="king" />
        <PigPortrait type="king" />
      </div>,
    );

    const { ids, refs } = collectGradientIdsAndRefs(container);
    expect(ids.length).toBeGreaterThanOrEqual(15);
    expect(new Set(ids).size).toBe(ids.length);
    for (const ref of refs) {
      expect(ids).toContain(ref);
    }
  });

  it('generates unique gradient IDs for repeated LevelPreviewSvg instances', () => {
    const { container } = render(
      <div>
        <LevelPreviewSvg level={LEVELS[0]} />
        <LevelPreviewSvg level={LEVELS[0]} />
      </div>,
    );

    const { ids, refs } = collectGradientIdsAndRefs(container);
    expect(ids.length).toBe(2);
    expect(new Set(ids).size).toBe(ids.length);
    for (const ref of refs) {
      expect(ids).toContain(ref);
    }
  });
});
