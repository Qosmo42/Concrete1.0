import { expect, test } from '@playwright/test';

const PROGRESS_STORAGE_KEY = 'featherfling2d_progress_v1';

async function mockCameraDenied(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () =>
          Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
      },
    });
  });
}

async function mockCameraStream(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 120;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const stream = canvas.captureStream(10);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () => Promise.resolve(stream),
      },
    });
  });
}

async function waitForAimingAndDrag(
  page: import('@playwright/test').Page,
  expectedBird: string,
  pullDx = -85,
  pullDy = 30,
) {
  await expect(page.locator('span', { hasText: new RegExp(`^${expectedBird}$`) })).toBeVisible({
    timeout: 6000,
  });
  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();

  // Slingshot anchor sits near (14.5%, 64.5%) of the viewport in 1280x720 framing
  const startX = box!.x + box!.width * 0.145;
  const startY = box!.y + box!.height * 0.645;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + pullDx, startY + pullDy, { steps: 6 });
}

test.describe('FeatherFling 2D browser gameplay', () => {
  test('starts level 1, keeps mouse aiming functional when camera is denied, and supports restart', async ({
    page,
  }) => {
    await mockCameraDenied(page);

    await page.goto('/');
    await expect(page.getByRole('button', { name: /start game/i })).toBeVisible();

    await page.getByRole('button', { name: /start game/i }).click();

    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await expect(page.getByText(/camera permission denied/i)).toBeVisible();

    await waitForAimingAndDrag(page, 'Red', -85, 35);

    await expect(page.getByText(/Power \d+%/i)).toBeVisible();
    await page.mouse.up();

    await page.getByRole('button', { name: /restart level/i }).click();
    await expect(page.getByText(/Score\s*0/)).toBeVisible();
  });

  test('minimizing webcam preview keeps the underlying video element mounted', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /start game/i }).click();

    const video = page.locator('video');
    await expect(video).toHaveCount(1);

    await page.getByRole('button', { name: /hide webcam preview/i }).click();
    await expect(page.getByRole('button', { name: /show webcam preview/i })).toBeVisible();
    await expect(video).toHaveCount(1);
  });

  test('opens level select and filters levels by biome', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /^levels$/i }).click();

    await expect(page.getByRole('heading', { name: /select level/i })).toBeVisible();
    await page.getByRole('tab', { name: 'Canyon' }).click();

    await expect(page.getByText('Redrock Span')).toBeVisible();
    await expect(page.getByText('Meadow Outpost')).toHaveCount(0);
  });

  test('customizes flock order in character select and launches with the chosen bird', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.goto('/');

    await page.getByRole('button', { name: /flock/i }).click();
    await expect(page.getByRole('heading', { name: /choose your flock/i })).toBeVisible();

    await page.getByRole('button', { name: /Bomb Demolitionist/i }).click();
    await page.getByRole('button', { name: /assign bomb to slot #1/i }).click();
    await expect(page.getByRole('button', { name: /select slot 1: bomb/i })).toBeVisible();

    await page.getByRole('button', { name: /launch level/i }).click();
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await expect(page.locator('span', { hasText: /^Bomb$/ })).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Shockwave blast')).toBeVisible();
  });

  test('reflects saved progress on menu & level select and launches unlocked level 2 cleanly', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.addInitScript((key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          '1': { stars: 2, bestScore: 14500, completed: true },
        }),
      );
    }, PROGRESS_STORAGE_KEY);

    await page.goto('/');
    await expect(page.getByRole('button', { name: /continue · lv 2/i })).toBeVisible();
    await expect(page.getByText(/2 \/ 30/)).toBeVisible();

    // Open Level Select and verify saved Level 1 score and unlocked Level 2 card
    await page.getByRole('button', { name: /^levels$/i }).click();
    await expect(page.getByText('14,500')).toBeVisible();
    const level2Card = page.getByRole('button', { name: /sky island perch/i });
    await expect(level2Card).toBeEnabled();

    // Launch Level 2 through Character Select and verify fresh Level 2 initialization
    await level2Card.click();
    await expect(page.getByRole('heading', { name: /choose your flock/i })).toBeVisible();
    await page.getByRole('button', { name: /launch level/i }).click();

    await expect(page.getByText(/Lv 2/)).toBeVisible();
    await expect(page.getByText(/Sky Island Perch/)).toBeVisible();
    await expect(page.getByText(/Score\s*0/)).toBeVisible();
    await expect(page.getByText(/4\/4/)).toBeVisible();
  });

  test('launches a bird, triggers its special ability mid-air, and restarts cleanly', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.goto('/');

    // Swap Chuck into slot 1 so we have an unmistakable mid-air dash ability
    await page.getByRole('button', { name: /flock/i }).click();
    await page.getByRole('button', { name: /Chuck Speedster/i }).click();
    await page.getByRole('button', { name: /swap chuck/i }).click();
    await page.getByRole('button', { name: /launch level/i }).click();

    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await waitForAimingAndDrag(page, 'Chuck', -95, 25);
    await page.mouse.up();

    // Trigger Chuck's superspeed dash mid-air via Space
    await page.waitForTimeout(180);
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: /superspeed dash/i })).toHaveCount(0);

    // Restart level and verify Chuck + score reset
    await page.getByRole('button', { name: /restart level/i }).click();
    await expect(page.getByText(/Score\s*0/)).toBeVisible();
    await expect(page.getByText(/3\/3/)).toBeVisible();
    await expect(page.locator('span', { hasText: /^Chuck$/ })).toBeVisible({ timeout: 6000 });
  });

  test('enabling then disabling the camera leaves mouse slingshot controls functional', async ({
    page,
  }) => {
    await mockCameraStream(page);
    await page.goto('/');

    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.getByText(/Lv 1/)).toBeVisible();

    // Cancel setup or turn off active camera depending on whether external WASM CDN finishes loading
    const disableBtn = page.getByRole('button', {
      name: /turn off camera|cancel camera setup/i,
    });
    if ((await disableBtn.count()) > 0) {
      await disableBtn.first().click();
    }

    await expect(page.getByText('Camera off', { exact: true })).toBeVisible();
    await waitForAimingAndDrag(page, 'Red', -80, 30);

    await expect(page.getByText(/Power \d+%/i)).toBeVisible();
    await page.mouse.up();
  });

  test('survives browser resize across desktop, mobile landscape, and portrait during gameplay', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await page.waitForTimeout(1600);

    const canvas = page.locator('canvas').first();

    // Mobile landscape
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await expect(page.getByRole('button', { name: /restart level/i })).toBeVisible();
    const landBox = await canvas.boundingBox();
    expect(landBox?.width).toBeGreaterThan(700);
    expect(landBox?.height).toBeGreaterThan(300);

    // Mobile portrait
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    const portBox = await canvas.boundingBox();
    expect(portBox?.width).toBeGreaterThan(300);
    expect(portBox?.height).toBeGreaterThan(700);

    // Back to desktop & verify mouse slingshot aiming still responds
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitForAimingAndDrag(page, 'Red', -80, 25);
    await expect(page.getByText(/Power \d+%/i)).toBeVisible();
    await page.mouse.up();
  });

  test('enters and exits fullscreen cleanly from menu and active gameplay', async ({ page }) => {
    await page.addInitScript(() => {
      let currentFullscreen: Element | null = null;
      Object.defineProperty(Document.prototype, 'fullscreenElement', {
        configurable: true,
        get: () => currentFullscreen,
      });
      Object.defineProperty(Element.prototype, 'requestFullscreen', {
        configurable: true,
        value: function (this: Element) {
          currentFullscreen = this;
          document.dispatchEvent(new Event('fullscreenchange'));
          return Promise.resolve();
        },
      });
      Object.defineProperty(Document.prototype, 'exitFullscreen', {
        configurable: true,
        value: () => {
          currentFullscreen = null;
          document.dispatchEvent(new Event('fullscreenchange'));
          return Promise.resolve();
        },
      });
    });

    await mockCameraDenied(page);
    await page.goto('/');

    await page.getByRole('button', { name: /enter fullscreen/i }).click();
    await expect(page.getByRole('button', { name: /exit fullscreen/i })).toBeVisible();

    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.getByRole('button', { name: /exit fullscreen/i })).toBeVisible();

    await page.getByRole('button', { name: /exit fullscreen/i }).click();
    await expect(page.getByRole('button', { name: /enter fullscreen/i })).toBeVisible();
  });

  test('has no horizontal overflow in portrait or landscape and persists settings choices', async ({
    page,
  }) => {
    await mockCameraDenied(page);

    // Portrait menu check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const portraitOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(portraitOverflow).toBeLessThanOrEqual(1);

    // Open Settings, enable Reduced Motion & Low quality, verify persistence across reload
    await page.getByRole('button', { name: /open settings/i }).click();
    await expect(page.getByRole('dialog', { name: /settings/i })).toBeVisible();
    await page.getByRole('checkbox', { name: /reduced motion/i }).click();
    await page
      .getByRole('radiogroup', { name: /graphics quality/i })
      .getByRole('radio', { name: 'Low' })
      .click();
    await page.getByRole('button', { name: /^done$/i }).click();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');

    // Landscape active gameplay overflow check
    await page.setViewportSize({ width: 844, height: 390 });
    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    const landscapeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(landscapeOverflow).toBeLessThanOrEqual(1);
  });
});

