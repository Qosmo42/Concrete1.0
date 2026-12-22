import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('affiche une ouverture animée puis ne la rejoue pas pendant la navigation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'Ouverture de Maelia' })).toBeVisible();
  await expect(page.locator('.launch-screen')).toHaveCount(0, { timeout: 5000 });
  await expect(page.getByRole('heading', { name: 'Quelle maille allons-nous créer ?' })).toBeVisible();
  await page.getByRole('button', { name: 'Bibliothèque', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bibliothèque de points' })).toBeVisible();
  await expect(page.locator('.launch-screen')).toHaveCount(0);
});

test('respecte le paramètre système de réduction des animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.launch-screen')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Quelle maille allons-nous créer ?' })).toBeVisible();
});

test('affiche un tableau de bord lisible sans erreur JavaScript', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Quelle maille allons-nous créer ?' })).toBeVisible();
  await expect(page.locator('.stat-card')).toHaveCount(4);
  await expect(page.locator('.quick-actions > button')).toHaveCount(3);
  const templateSelect = page.getByLabel('Je souhaite créer');
  await expect(templateSelect).toHaveCSS('color', 'rgb(48, 38, 51)');
  await expect(templateSelect).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(templateSelect.locator('option').first()).toHaveCSS('color', 'rgb(48, 38, 51)');
  expect(errors).toEqual([]);
});

test('crée un patron, suit un rang, exporte le PDF et retrouve tout après rechargement', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.locator('.sidebar-create').click();
  await page.getByLabel('Nom de votre projet').fill('Écharpe test E2E');
  await page.getByRole('button', { name: 'Continuer' }).click();

  await page.locator('.stitch-option').filter({ hasText: 'Maille serrée' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByLabel('Mailles pour 10 cm').fill('10');
  await page.getByLabel('Rangs pour 10 cm').fill('10');
  await page.getByRole('button', { name: 'Générer mon patron' }).click();

  await expect(page.getByRole('heading', { name: 'Écharpe test E2E' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Patron visuel' })).toBeVisible();
  await expect(page.locator('.pattern-visual-format')).toHaveText('En ligne');
  await expect(page.locator('.pattern-visual-grid [role="gridcell"]')).toHaveCount(576);
  await expect(page.locator('.pattern-visual-page-label')).toContainText('Rangs 1–24');
  await page.getByRole('button', { name: 'Page de schéma suivante' }).click();
  await expect(page.locator('.pattern-visual-page-label')).toContainText('Rangs 25–48');
  await page.getByRole('button', { name: 'Page de schéma précédente' }).click();
  await expect(page.locator('.document-metrics > div').nth(0)).toContainText('24');
  await expect(page.locator('.document-metrics > div').nth(2)).toContainText('160');
  await page.getByRole('button', { name: 'Valider le rang suivant' }).click();
  await expect(page.locator('.row-counter strong')).toHaveText('1');
  await expect(page.locator('.pattern-visual-cell.current-row')).toHaveCount(24);

  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter en PDF' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('echarpe-test-e2e.pdf');
  const path = testInfo.outputPath('patron.pdf');
  await download.saveAs(path);
  const pdf = await readFile(path);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.length).toBeGreaterThan(5000);

  await page.reload();
  await expect(page.getByText('Écharpe test E2E', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Ouvrir Écharpe test E2E' }).click();
  await expect(page.locator('.row-counter strong')).toHaveText('1');
  await expect(page.getByRole('heading', { name: 'Patron visuel' })).toBeVisible();
});

test('génère un patron visuel en cercle et parcourt les tours', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.locator('.sidebar-create').click();
  await page.locator('.template-card').filter({ hasText: 'Tour de cou' }).click();
  await page.getByLabel('Nom de votre projet').fill('Tour de cou visuel E2E');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.locator('.generator-shape-selector').getByRole('button', { name: /En cercle/ }).click();
  await expect(page.getByText('Circonférence (cm)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Générer mon patron' }).click();

  await expect(page.getByRole('heading', { name: 'Tour de cou visuel E2E' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Patron visuel' })).toBeVisible();
  await expect(page.locator('.pattern-visual-format')).toHaveText('En cercle');
  await expect(page.locator('.pattern-visual .circle-grid')).toBeVisible();
  await expect(page.locator('.pattern-visual .circle-grid [role="gridcell"]')).toHaveCount(264);
  await expect(page.locator('.pattern-visual-page-label')).toHaveText('Tours 1–8 sur 88');
  await page.getByRole('button', { name: 'Page de schéma suivante' }).click();
  await expect(page.locator('.pattern-visual-page-label')).toHaveText('Tours 9–16 sur 88');
  await expect(page.locator('.pattern-visual .circle-grid [role="gridcell"]')).toHaveCount(264);
  await expect(page.getByText('Tours suivants — 88 tours au total', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Valider le tour suivant' }).click();
  await expect(page.locator('.row-counter strong')).toHaveText('1');
  await page.locator('.main-nav').getByRole('button', { name: /Mes projets/ }).click();
  await expect(page.getByText('Tour 1 sur 88', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Valider le tour suivant de Tour de cou visuel E2E' })).toBeVisible();
});

test('recherche une fiche, ajoute un favori et réutilise le point', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Bibliothèque', exact: true }).click();
  await expect(page.locator('.stitch-card')).toHaveCount(13);
  await page.getByLabel('Rechercher un point').fill('granny');
  await expect(page.locator('.stitch-card')).toHaveCount(1);
  await page.locator('.stitch-card-main').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter ou retirer des favoris' }).click();
  await page.getByRole('button', { name: 'Utiliser dans un patron' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.locator('.stitch-option.selected')).toContainText('Point granny');
});

test('dessine, remplit, annule, rétablit et conserve la grille', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Éditeur de grille', exact: true }).click();
  await page.locator('.page-actions').getByRole('button', { name: 'Nouvelle grille' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nom du motif').fill('Motif test E2E');
  await dialog.locator('input[type="number"]').nth(0).fill('4');
  await dialog.locator('input[type="number"]').nth(1).fill('4');
  await dialog.getByRole('button', { name: 'Créer la grille' }).click();

  const cells = page.getByRole('gridcell');
  await expect(cells).toHaveCount(16);
  await cells.nth(0).click();
  await cells.nth(5).click();
  await expect(page.locator('.grid-cell.filled')).toHaveCount(2);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.locator('.grid-cell.filled')).toHaveCount(1);
  await page.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await expect(page.locator('.grid-cell.filled')).toHaveCount(2);

  await page.getByRole('button', { name: 'Remplir', exact: true }).click();
  await cells.nth(15).click();
  await expect(page.locator('.grid-cell.filled')).toHaveCount(16);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.locator('.grid-cell.filled')).toHaveCount(2);

  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter la grille' }).click();
  const download = await downloadEvent;
  const path = testInfo.outputPath('grille.pdf');
  await download.saveAs(path);
  const pdf = await readFile(path);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

  await page.reload();
  await page.getByRole('button', { name: 'Éditeur de grille', exact: true }).click();
  await expect(page.locator('.grid-name-input')).toHaveValue('Motif test E2E');
  await expect(page.locator('.grid-cell.filled')).toHaveCount(2);
});

test('crée, dessine, exporte et retrouve une grille en cercle', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Éditeur de grille', exact: true }).click();
  await page.locator('.page-actions').getByRole('button', { name: 'Nouvelle grille' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nom du motif').fill('Cercle test E2E');
  await dialog.getByRole('button', { name: /En cercle/ }).click();
  await dialog.getByLabel('Mailles au premier tour').fill('6');
  await dialog.getByLabel('Augmentations par tour').fill('6');
  await dialog.getByLabel(/Nombre de tours/).fill('4');
  await dialog.getByRole('button', { name: 'Créer la grille' }).click();

  const cells = page.getByRole('gridcell');
  await expect(page.locator('.circle-grid')).toBeVisible();
  await expect(cells).toHaveCount(60);
  await cells.nth(0).click();
  await cells.nth(6).click();
  await expect(page.locator('.circle-grid-cell.filled')).toHaveCount(2);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.locator('.circle-grid-cell.filled')).toHaveCount(1);
  await page.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await expect(page.locator('.circle-grid-cell.filled')).toHaveCount(2);

  await page.getByRole('button', { name: 'Remplir', exact: true }).click();
  await cells.nth(1).click();
  expect(await page.locator('.circle-grid-cell.filled').count()).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.locator('.circle-grid-cell.filled')).toHaveCount(2);

  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter la grille' }).click();
  const download = await downloadEvent;
  const path = testInfo.outputPath('cercle.pdf');
  await download.saveAs(path);
  const pdf = await readFile(path);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

  await page.reload();
  await page.getByRole('button', { name: 'Éditeur de grille', exact: true }).click();
  await expect(page.locator('.grid-name-input')).toHaveValue('Cercle test E2E');
  await expect(page.locator('.circle-grid')).toBeVisible();
  await expect(page.getByRole('gridcell')).toHaveCount(60);
  await expect(page.locator('.circle-grid-cell.filled')).toHaveCount(2);
});

test('reste utilisable sur un petit écran', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  await expect(page.locator('.sidebar-open')).toBeVisible();
  await page.getByRole('button', { name: 'Bibliothèque', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bibliothèque de points' })).toBeVisible();
  const hasHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(hasHorizontalOverflow).toBe(false);
});
