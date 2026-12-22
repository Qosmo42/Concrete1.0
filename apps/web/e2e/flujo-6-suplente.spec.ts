import { expect, test } from '@playwright/test';

const ORG = 'Sindicato de Trabajadores del Comercio del Litoral';

async function ingresar(page: import('@playwright/test').Page, usuario: string) {
  await page.context().clearCookies();
  await page.goto('/ingreso');
  await page.getByLabel('Organización').selectOption({ label: ORG });
  await page.getByLabel('Usuario').selectOption({ label: usuario });
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('flujo 6: la suplente toma una consulta de la titular y responde', async ({ page }) => {
  const contacto = `5493402${Math.floor(Math.random() * 900000 + 100000)}`;
  const perfil = `Cobertura ${contacto.slice(-4)}`;
  await page.goto('/dev/simulador');
  await page.getByLabel('Organización').selectOption({ label: ORG });
  await page.getByLabel('Identificador del contacto').fill(contacto);
  await page.getByLabel('Nombre del perfil').fill(perfil);
  await page.getByRole('button', { name: 'Enviar mensaje simulado' }).click();
  await page.locator('.swal2-confirm').click();
  await expect(page.getByText('Mensaje simulado enviado')).toBeVisible();

  // La titular responde y queda a su cargo.
  await ingresar(page, 'Operadora Titular · operadora');
  await page.getByPlaceholder('Buscar por nombre o mensaje').fill(perfil);
  await page.getByRole('button', { name: new RegExp(perfil) }).click();
  await page.getByLabel('Escribí tu respuesta…').fill('Hola, soy la titular');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByRole('log').getByText('Hola, soy la titular')).toBeVisible();
  await page.getByRole('button', { name: 'Ficha', exact: true }).click();
  await expect(page.getByText('A cargo: Operadora Titular')).toBeVisible();

  // La suplente la toma.
  await ingresar(page, 'Operadora Suplente · suplente');
  await page.getByPlaceholder('Buscar por nombre o mensaje').fill(perfil);
  await page.getByRole('button', { name: new RegExp(perfil) }).click();
  await page.getByRole('button', { name: 'Tomar consulta' }).click();
  await page.locator('.swal2-confirm').click();
  await page.getByRole('button', { name: 'Ficha', exact: true }).click();
  await expect(page.getByText('A cargo: Operadora Suplente')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Tomar consulta' })).toHaveCount(0);
  await page.getByLabel('Escribí tu respuesta…').fill('Hola, ahora te atiendo yo');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByRole('log').getByText('Hola, ahora te atiendo yo')).toBeVisible();
});

test('flujo 7: la comisión ve indicadores y no puede abrir conversaciones', async ({ page }) => {
  await ingresar(page, 'Miembro de Comisión · comision');
  await expect(page).toHaveURL(/\/indicadores/);
  await expect(page.getByRole('heading', { name: 'Indicadores' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bandeja' })).toHaveCount(0);
  const respuesta = await page.request.get('/api/bandeja');
  expect(respuesta.status()).toBe(403);
});
