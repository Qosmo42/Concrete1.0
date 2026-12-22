import { expect, test } from '@playwright/test';

const unico = () => `5493400${Math.floor(Math.random() * 900000 + 100000)}`;

test('flujo 1: mensaje simulado → bandeja → respuesta de la operadora', async ({ page }) => {
  const contacto = unico();
  const perfil = `Prueba ${contacto.slice(-4)}`;

  // 1. Llega un mensaje por el simulador (sin servicios externos).
  await page.goto('/dev/simulador');
  await page
    .getByLabel('Organización')
    .selectOption({ label: 'Sindicato de Trabajadores del Comercio del Litoral' });
  await page.getByLabel('Identificador del contacto').fill(contacto);
  await page.getByLabel('Nombre del perfil').fill(perfil);
  await page.getByRole('textbox', { name: /^Mensaje/ }).fill('Hola, tengo una consulta');
  await page.getByRole('button', { name: 'Enviar mensaje simulado' }).click();
  await page.locator('.swal2-confirm').click();
  await expect(page.getByText('Mensaje simulado enviado')).toBeVisible();

  // 2. La operadora entra y lo ve en la bandeja.
  await page.goto('/ingreso');
  await page
    .getByLabel('Organización')
    .selectOption({ label: 'Sindicato de Trabajadores del Comercio del Litoral' });
  await page.getByLabel('Usuario').selectOption({ label: 'Operadora Titular · operadora' });
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByPlaceholder('Buscar por nombre o mensaje').fill(perfil);
  const fila = page.getByRole('button', { name: new RegExp(perfil) });
  await expect(fila).toBeVisible();
  await expect(fila.getByText('Nueva')).toBeVisible();
  await page.screenshot({
    path: process.env.CAPTURAS ? `${process.env.CAPTURAS}/bandeja.png` : undefined,
  });

  // 3. Abre la conversación y responde.
  await fila.click();
  await expect(page.getByText('Hola, tengo una consulta')).toBeVisible();
  await page.getByLabel('Escribí tu respuesta…').fill('Hola, te ayudamos enseguida');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByRole('log').getByText('Hola, te ayudamos enseguida')).toBeVisible();
  await expect(page.getByRole('log')).toBeVisible();
  await expect(page.getByText('En atención').first()).toBeVisible();
  await page.screenshot({
    path: process.env.CAPTURAS ? `${process.env.CAPTURAS}/conversacion.png` : undefined,
  });
});
