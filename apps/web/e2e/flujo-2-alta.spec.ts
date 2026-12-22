import { expect, test } from '@playwright/test';

const ORG = 'Sindicato de Trabajadores del Comercio del Litoral';

test('flujo 2: alta con dos permisos y validación web (un DNI fuera del padrón no valida)', async ({
  page,
  browser,
}) => {
  const contacto = `5493403${Math.floor(Math.random() * 900000 + 100000)}`;
  const perfil = `Alta ${contacto.slice(-4)}`;
  await page.goto('/dev/simulador');
  await page.getByLabel('Organización').selectOption({ label: ORG });
  await page.getByLabel('Identificador del contacto').fill(contacto);
  await page.getByLabel('Nombre del perfil').fill(perfil);
  await page.getByRole('button', { name: 'Enviar mensaje simulado' }).click();
  await page.locator('.swal2-confirm').click();
  await expect(page.getByText('Mensaje simulado enviado')).toBeVisible();

  await page.goto('/ingreso');
  await page.getByLabel('Organización').selectOption({ label: ORG });
  await page.getByLabel('Usuario').selectOption({ label: 'Operadora Titular · operadora' });
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByPlaceholder('Buscar por nombre o mensaje').fill(perfil);
  await page.getByRole('button', { name: new RegExp(perfil) }).click();
  await page.getByRole('button', { name: 'Enviar enlace de validación' }).click();
  await page.locator('.swal2-confirm').click();
  await expect(page.getByText('Enlace de validación enviado por el chat')).toBeVisible();
  const enlace = (await page.getByRole('log').getByText(/\/v\//).first().textContent())?.match(
    /http\S+/,
  )?.[0];
  expect(enlace).toBeTruthy();

  // La persona abre el enlace en su celular.
  const celular = await browser.newContext({
    viewport: { width: 390, height: 800 },
    locale: 'es-AR',
  });
  const publica = await celular.newPage();
  await publica.goto(enlace as string);
  await expect(publica.getByRole('heading', { name: /Bienvenido\/a a Sindicato/ })).toBeVisible();
  await publica.getByRole('button', { name: 'Empezar' }).click();
  const continuar = publica.getByRole('button', { name: 'Continuar' });
  await expect(continuar).toBeDisabled();
  await publica.getByLabel(/Acepto que me respondan/).check();
  await publica.getByLabel(/Quiero recibir avisos/).check();
  await continuar.click();
  // El camino con un DNI del padrón se prueba en la integración de la API (los DNI sembrados están cifrados).
  await publica.getByLabel('Número de DNI').fill('1111111');
  await publica.getByLabel('Lugar de trabajo').fill('Nadie');
  await publica.getByRole('button', { name: 'Validar mis datos' }).click();
  await expect(publica.getByRole('heading', { name: 'Recibimos tu solicitud' })).toBeVisible();
  await celular.close();

  // Un DNI que no está en el padrón no valida a nadie: la persona sigue sin validar.
  await page.goto('/bandeja');
  await page.getByPlaceholder('Buscar por nombre o mensaje').fill(perfil);
  await page.getByRole('button', { name: new RegExp(perfil) }).click();
  await page.getByRole('button', { name: 'Ficha', exact: true }).click();
  await expect(page.getByText('sin validar').first()).toBeVisible();
});
