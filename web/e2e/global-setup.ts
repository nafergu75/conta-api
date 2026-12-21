import { chromium, FullConfig } from '@playwright/test';

/**
 * Setup global: login una sola vez y reutilizar la sesión en todos los tests
 */
async function globalSetup(config: FullConfig) {
  const baseURL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';
  // SOB-07: las credenciales no van en el codigo. Para el e2e local, las del
  // usuario de pruebas de la base local (las del seed).
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) {
    throw new Error('Faltan E2E_EMAIL y E2E_PASSWORD: define el usuario de pruebas del e2e (por ejemplo, el del seed de la base local).');
  }
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  // Navegar al login
  await page.goto(`${baseURL}/login`, { waitUntil: 'networkidle' });

  // Rellenar y enviar formulario de login
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');

  // Esperar a que se redirija al dashboard
  await page.waitForURL(`${baseURL}/dashboard*`, { timeout: 30000 });

  // Guardar el estado de autenticación (cookies + localStorage)
  await context.storageState({ path: '.auth/user.json' });

  await browser.close();
}

export default globalSetup;
