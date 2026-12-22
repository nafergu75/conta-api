// SOB-11: la raiz ya no muestra la landing de plantilla (clientes, cifras y
// precios inventados). app/page.tsx redirige a /login y los componentes de
// la landing, que solo usaba esa pagina, se han borrado. Tampoco quedan el
// enlace al repositorio de GitHub ni enlaces vacios (href="#").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const leer = (rel) => readFileSync(path.join(web, rel), 'utf8');

test('app/page.tsx redirige a /login con next/navigation', () => {
  const pagina = leer('app/page.tsx');
  assert.match(pagina, /import\s*\{\s*redirect\s*\}\s*from\s*['"]next\/navigation['"]/);
  assert.match(pagina, /redirect\(\s*['"]\/login['"]\s*\)/);
  assert.doesNotMatch(pagina, /@\/components\//);
});

test('no vuelven los componentes de la landing', () => {
  const landing = [
    'Navbar',
    'HeroSection',
    'ProblemAgitationSolutionSection',
    'SocialProofSection',
    'FeatureGrid',
    'IntegrationsSection',
    'PricingSection',
    'FinalCTASection',
    'Footer',
  ].map((c) => `components/${c}.tsx`);
  assert.deepEqual(landing.filter((f) => existsSync(path.join(web, f))), []);
});

function ficherosTsx(dir) {
  const salida = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) salida.push(...ficherosTsx(ruta));
    else if (/\.(tsx|ts|jsx|js)$/.test(nombre)) salida.push(ruta);
  }
  return salida;
}

test('el Footer (y el resto de la app) no enlaza a github.com ni usa href="#"', () => {
  const footer = path.join(web, 'components/Footer.tsx');
  if (existsSync(footer)) {
    const codigo = readFileSync(footer, 'utf8');
    assert.doesNotMatch(codigo, /github\.com/);
    assert.doesNotMatch(codigo, /href=["']#["']/);
  }
  const malos = [...ficherosTsx(path.join(web, 'app')), ...ficherosTsx(path.join(web, 'components'))].filter((f) =>
    /github\.com|href=["']#["']/.test(readFileSync(f, 'utf8')),
  );
  assert.deepEqual(malos.map((f) => path.relative(web, f)), []);
});

// Revision SOB-11: "/" ahora redirige a /login y /login no reenvia al panel
// a quien ya tiene sesion. Un enlace a "/" dentro de la app saca al usuario
// a la pantalla de login (o la recarga dando un rodeo).
test('ningun fichero de app/ ni de components/ enlaza a "/"', () => {
  const malos = [...ficherosTsx(path.join(web, 'app')), ...ficherosTsx(path.join(web, 'components'))].filter((f) =>
    /href=(["']\/["']|\{\s*["'`]\/["'`]\s*\})/.test(readFileSync(f, 'utf8')),
  );
  assert.deepEqual(malos.map((f) => path.relative(web, f)), []);
});
