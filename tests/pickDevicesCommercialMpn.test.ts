/**
 * CircuitLoft — PickDevicesModal Clean Preview Panel & 5-MPN Commercial Manufacturer Catalog Suite
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CATALOG_SHORT_NAMES,
  COMMERCIAL_PART_VARIANTS,
  ELECTRONICS_FAMILY_IDS,
  PHASE48_FAMILY_CATALOG_IDS,
  buildCatalogDeviceFromUserSavedPart,
  findCommercialVariant,
  getCatalogDevice,
  getCatalogShortName,
  getCommercialVariants,
  getDefaultParams15,
  getElectronicsFamilyId,
  getLibraryCatalogDevices,
  isCustomBlankCatalogId,
} from '../src/core/catalog';
import { useStudioStore } from '../src/store/useStudioStore';

const PROJECT_ROOT = path.resolve(__dirname, '..');

describe('PickDevicesModal — Clean Left Column & 5-MPN Famous Commercial Serial Numbers', () => {
  it('defines exactly 5 immutable famous commercial MPN variants for every real Phase 48 8x7 electronics form and 0 for blank boxes', () => {
    for (const fam of ELECTRONICS_FAMILY_IDS) {
      for (const catalogId of PHASE48_FAMILY_CATALOG_IDS[fam]) {
        const variants = getCommercialVariants(catalogId);
        if (isCustomBlankCatalogId(catalogId)) {
          expect(variants, `${catalogId} blank box must have 0 commercial variants`).toHaveLength(0);
        } else {
          expect(variants, `${catalogId} must have exactly 5 commercial MPNs`).toHaveLength(5);
          expect(Object.isFrozen(variants)).toBe(true);
          const seenIds = new Set<string>();
          for (const item of variants) {
            expect(item.mpn.trim().length).toBeGreaterThan(4);
            expect(seenIds.has(item.id)).toBe(false);
            seenIds.add(item.id);
          }
        }
      }
    }

    // Verify Carbon Film 0.25W resistor has 5 famous commercial MPNs with authentic nominal values
    const carbonMpns = getCommercialVariants('res-family-carbon-025w');
    expect(carbonMpns).toHaveLength(5);
    expect(carbonMpns.map((v) => v.mpn).join(' | ')).toContain('Yageo');
    expect(carbonMpns.map((v) => v.mpn).join(' | ')).toContain('KOA Speer');
    expect(carbonMpns.map((v) => v.mpn).join(' | ')).toContain('Panasonic');

    // Verify Common-Mode Choke has 5 famous commercial MPNs (Würth, TDK, Murata, Bourns, KEMET)
    const cmcMpns = getCommercialVariants('ind-family-common-mode');
    expect(cmcMpns).toHaveLength(5);
    expect(cmcMpns[0].mpn).toContain('Würth');

    // Every entry in COMMERCIAL_PART_VARIANTS has exactly 5 frozen items
    const allEntries = Object.entries(COMMERCIAL_PART_VARIANTS);
    expect(allEntries.length).toBeGreaterThanOrEqual(90);
    for (const [cid, list] of allEntries) {
      expect(list, `${cid} should have 5 MPNs`).toHaveLength(5);
    }

    // Every real library-visible resistor, capacitor, inductor, transformer, diode, transistor, logic IC is covered
    const coveredCategories = new Set([
      'resistors',
      'capacitors',
      'inductors',
      'transformers',
      'diodes',
      'transistors',
      'ics',
      'logic',
      'electromechanical',
    ]);
    for (const dev of getLibraryCatalogDevices()) {
      if (!coveredCategories.has(dev.category) || isCustomBlankCatalogId(dev.id)) continue;
      expect(
        getCommercialVariants(dev.id),
        `Library device ${dev.id} (${dev.partNumber}) missing 5 commercial MPNs`
      ).toHaveLength(5);
    }
  });

  it('removes the 2 top redundant description cards, pre-placement value editor, and bottom physical specs strip', () => {
    const pickSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PickDevicesModal.tsx'),
      'utf8'
    );
    // Removed clutter from left preview column & part-code cell & sidebar labels
    expect(pickSrc).not.toContain('data-testid="pick-selected-app-tag"');
    expect(pickSrc).not.toContain('data-testid="pick-selected-eng-point"');
    expect(pickSrc).not.toContain('data-testid="pick-parametric-value-bar"');
    expect(pickSrc).not.toContain('vc-preview-specs');
    expect(pickSrc).not.toContain('vc-part-sub-row');
    expect(pickSrc).not.toContain('vc-part-app-tag');
    expect(pickSrc).not.toContain('(۷ + ۱');
    expect(pickSrc).not.toContain('(7 + 1');

    // Simple search placeholder in translations
    const trSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'i18n', 'translations.ts'),
      'utf8'
    );
    expect(trSrc).toContain("pickSearchPlaceholder: 'جستجو'");
    expect(trSrc).toContain("pickSearchPlaceholder: 'Search'");

    // PickDevicesModal uses concise short names for every library-visible part
    expect(pickSrc).toContain('getCatalogShortName');
    const visible = getLibraryCatalogDevices();
    expect(visible.length).toBeGreaterThanOrEqual(140);
    for (const dev of visible) {
      expect(CATALOG_SHORT_NAMES[dev.id], `Missing short name for ${dev.id}`).toBeDefined();
      const shortFa = getCatalogShortName(dev, 'fa');
      const shortEn = getCatalogShortName(dev, 'en');
      expect(shortFa.length).toBeGreaterThan(2);
      expect(shortEn.length).toBeGreaterThan(2);
      expect(shortFa).not.toContain('مقدار قابل تنظیم');
      expect(shortFa).not.toContain('دیتاشیت خالی');
      expect(shortFa).not.toContain('پکیج');
    }
    expect(getCatalogShortName({ id: 'res-family-cement-5w', nameFa: '', nameEn: '' }, 'fa')).toBe(
      'مقاومت سرامیکی'
    );
    expect(getCatalogShortName({ id: 'res-family-carbon-025w', nameFa: '', nameEn: '' }, 'fa')).toBe(
      'مقاومت کربنی'
    );
    expect(getCatalogShortName({ id: 'res-family-metal-025w', nameFa: '', nameEn: '' }, 'fa')).toBe(
      'مقاومت فیلم فلزی'
    );
    expect(getCatalogShortName({ id: 'ind-family-axial-rf', nameFa: '', nameEn: '' }, 'fa')).toBe(
      'سلف محوری RF'
    );

    // Kept clean 2-card preview (IEEE Schematic + Physical 2D/3D) & expandable 5-MPN drawer
    expect(pickSrc).toContain('pick-mpn-list-');
    expect(pickSrc).toContain('pick-mpn-item-');
    expect(pickSrc).toContain('vc-mpn-list');
    expect(pickSrc).toContain('getCommercialVariants');

    // Pre-placement CatalogDatasheetPage removes meta under physical preview, standalone Max Ratings card,
    // left placement box, and replaces Place CTA with Save-as-New-Part gated on actual parameter changes
    const dsSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'datasheet', 'CatalogDatasheetPage.tsx'),
      'utf8'
    );
    expect(dsSrc).not.toContain('catalog-ds-preset-');
    expect(dsSrc).not.toContain('vc-ds-preview-meta');
    expect(dsSrc).not.toContain('DatasheetRatingsStrip');
    expect(dsSrc).not.toContain('vc-ds-col-right');
    expect(dsSrc).not.toContain('catalog-ds-place-btn');
    expect(dsSrc).not.toContain('catalog-ds-header-place-btn');
    expect(dsSrc).toContain('ensureRatingsInDatasheetFields');
    expect(dsSrc).toContain('catalog-ds-save-btn');
    expect(dsSrc).toContain('catalog-ds-save-dialog');
    expect(dsSrc).toContain('findCommercialVariant');

    // Placed ComponentDatasheetModal also removes physical preview meta & standalone ratings card
    const compDsSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'ComponentDatasheetModal.tsx'),
      'utf8'
    );
    expect(compDsSrc).not.toContain('vc-ds-preview-meta');
    expect(compDsSrc).not.toContain('DatasheetRatingsStrip');
    expect(compDsSrc).toContain('ensureRatingsInDatasheetFields');
  });

  it('blocks saving when no parameter changed or name is empty, and saves modified part into its own section', () => {
    const s = useStudioStore.getState();
    const base = getCatalogDevice('res-family-cement-5w');
    expect(base).toBeDefined();
    const factory = getDefaultParams15('res-family-cement-5w');
    const initialCount = s.userSavedParts.length;

    // 1. Unchanged parameters -> strict NO-OP (returns null, nothing saved!)
    const noopUnchanged = s.saveUserCustomPart({
      name: 'مقاومت بدون تغییر',
      baseCatalogId: 'res-family-cement-5w',
      baselineParams: factory,
      currentParams: { ...factory },
      paramsOverrides: {},
    });
    expect(noopUnchanged).toBeNull();
    expect(useStudioStore.getState().userSavedParts).toHaveLength(initialCount);

    // 2. Modified parameter but blank name -> strict NO-OP
    const modifiedParams = { ...factory, ratedPowerW: 10, nominalValue: 47 };
    const noopBlankName = s.saveUserCustomPart({
      name: '   ',
      baseCatalogId: 'res-family-cement-5w',
      baselineParams: factory,
      currentParams: modifiedParams,
      paramsOverrides: { ratedPowerW: 10, nominalValue: 47 },
    });
    expect(noopBlankName).toBeNull();
    expect(useStudioStore.getState().userSavedParts).toHaveLength(initialCount);

    // 3. Modified parameter + valid name -> saves as new part in its own category ('resistors')!
    s.openCatalogDatasheet('res-family-cement-5w');
    const saved = s.saveUserCustomPart({
      name: 'مقاومت سرامیکی ۱۰ وات من',
      baseCatalogId: 'res-family-cement-5w',
      baselineParams: factory,
      currentParams: modifiedParams,
      paramsOverrides: { ratedPowerW: 10, nominalValue: 47 },
      numericValue: 47,
      displayValue: '47 Ω',
    });
    expect(saved).not.toBeNull();
    expect(saved!.name).toBe('مقاومت سرامیکی ۱۰ وات من');
    expect(useStudioStore.getState().catalogDatasheet).toBeNull();
    expect(useStudioStore.getState().lastSavedUserPartId).toBe(saved!.id);
    expect(useStudioStore.getState().userSavedParts.some((p) => p.id === saved!.id)).toBe(true);

    // Materialized device routes into the exact same category/family ('resistors')
    const mat = buildCatalogDeviceFromUserSavedPart(saved!, base!);
    expect(getElectronicsFamilyId(mat)).toBe('resistors');
    expect(mat.category).toBe('resistors');
    expect(mat.defaultParams15.ratedPowerW).toBe(10);
    expect(mat.defaultParams15.nominalValue).toBe(47);

    // Clean up saved test entry
    s.deleteUserCustomPart(saved!.id);
    expect(useStudioStore.getState().userSavedParts.some((p) => p.id === saved!.id)).toBe(false);
  });

  it('passes selected commercial MPN variant cleanly into openCatalogDatasheet and startPlacingDevice', () => {
    const s = useStudioStore.getState();
    const yageo = findCommercialVariant('res-family-carbon-025w', 'yageo-cfr25jb-220r');
    expect(yageo).not.toBeNull();
    expect(yageo?.numericValue).toBe(220);

    s.openCatalogDatasheet('res-family-carbon-025w', yageo!.id);
    expect(useStudioStore.getState().catalogDatasheet).toEqual({
      catalogId: 'res-family-carbon-025w',
      variantId: yageo!.id,
    });

    s.startPlacingDevice(
      'res-family-carbon-025w',
      yageo!.numericValue ?? null,
      yageo!.paramsPatch ? { ...yageo!.paramsPatch } : null
    );
    expect(useStudioStore.getState().placingCatalogId).toBe('res-family-carbon-025w');
    expect(useStudioStore.getState().pendingPlacementValue).toBe(220);
    expect(useStudioStore.getState().catalogDatasheet).toBeNull();
  });

  it('ensures all new MPN CSS classes exist in src/styles/studio.css with zero backdrop-filter', () => {
    const css = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'studio.css'), 'utf8');
    for (const cls of [
      'vc-part-expand-chevron',
      'vc-mpn-count-pill',
      'vc-mpn-drawer-row',
      'vc-mpn-drawer-cell',
      'vc-mpn-list',
      'vc-mpn-item',
      'vc-mpn-name',
    ]) {
      expect(css).toContain(`.${cls}`);
    }
    expect(css).not.toMatch(/backdrop-filter/i);
  });
});
