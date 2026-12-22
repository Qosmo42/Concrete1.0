import { expect, test } from '@playwright/test';

const ORG = 'Sindicato de Trabajadores del Comercio del Litoral';

async function ingresar(page: import('@playwright/test').Page, usuario: string) {
  await page.context().clearCookies();
  await page.goto('/ingreso');
  await page.getByLabel('Organización').selectOption({ label: ORG });
  await page.getByLabel('Usuario').selectOption({ label: usuario });
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('flujo 3: derivación → respuesta del área → revisión → envío → resuelta', async ({ page }) => {
  const contacto = `5493401${Math.floor(Math.random() * 900000 + 100000)}`;
  const perfil = `Derivada ${contacto.slice(-4)}`;
  const nota = `Despido sin preaviso ${contacto.slice(-4)}, revisar indemnización`;

  await page.goto('/dev/simulador');
  await page.getByLabel('Organización').selectOption({ label: ORG });
  await page.getByLabel('Identificador del contacto').fill(contacto);
  await page.getByLabel('Nombre del perfil').fill(perfil);
  await page.getByRole('textbox', { name: /^Mensaje/ }).fill('Me despidieron sin aviso');
  await page.getByRole('button', { name: 'Enviar mensaje simulado' }).click();
  await page.locator('.swal2-confirm').click();
  await expect(page.getByText('Mensaje simulado enviado')).toBeVisible();

  // La operadora deriva a Asesoría Legal con una nota.
  await ingresar(page, 'Operadora Titular · operadora');
  await page.getByPlaceholder('Buscar por nombre o mensaje').fill(perfil);
  await page.getByRole('button', { name: new RegExp(perfil) }).click();
  await page.getByRole('button', { name: 'Derivar', exact: true }).click();
  await page.getByRole('combobox', { name: /^Área/ }).selectOption({ label: 'Asesoría Legal' });
  await page.getByLabel(/Nota para el área/).fill(nota);
  await page.getByRole('dialog').getByRole('button', { name: 'Derivar' }).click();
  await page.locator('.swal2-confirm').click();
  await expect(page.getByText('Consulta derivada')).toBeVisible();

  // El área ve solo su derivación y responde.
  await ingresar(page, 'Responsable de Asesoría Legal · area');
  const tarjeta = page.getByRole('listitem').filter({ hasText: nota });
  await expect(tarjeta).toBeVisible();
  await tarjeta.getByLabel(/^Respuesta sobre/).fill('Corresponde indemnización completa');
  await tarjeta.getByRole('button', { name: 'Enviar respuesta' }).click();
  await page.locator('.swal2-confirm').click();
  await expect(page.getByText('Respuesta enviada a la operadora')).toBeVisible();

  // La operadora revisa, envía y resuelve.
  await ingresar(page, 'Operadora Titular · operadora');
  await page.getByPlaceholder('Buscar por nombre o mensaje').fill(perfil);
  await page.getByRole('button', { name: new RegExp(perfil) }).click();
  const revision = page.getByRole('region', { name: 'Revisión de la respuesta del área' });
  await expect(revision).toBeVisible();
  await revision.getByLabel('Texto a enviar').fill('Te corresponde la indemnización completa.');
  await revision.getByRole('button', { name: 'Enviar y resolver' }).click();
  await page.locator('.swal2-confirm').click();
  await expect(page.getByText('Respuesta enviada').first()).toBeVisible();
  await expect(
    page.getByRole('log').getByText('Te corresponde la indemnización completa.'),
  ).toBeVisible();
  await expect(page.getByText('Resuelta').first()).toBeVisible();
});
