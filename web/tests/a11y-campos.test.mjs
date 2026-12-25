// CAL-18: campos de formulario con nombre accesible y controles con clic usables con teclado.
// Se ejecuta con `npm test` (node:test). Usa ESLint y eslint-plugin-jsx-a11y, que ya vienen
// con eslint-config-next; no añade dependencias.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { ESLint, Linter } = require('eslint');
const { FlatCompat } = require('@eslint/eslintrc');
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Ficheros señalados por la auditoría (CAL-18).
const SENALADOS = [
  'components/suppliers/SupplierContactosTab.tsx',
  'components/suppliers/SupplierCuentasTab.tsx',
  'components/suppliers/ExportSupplierModal.tsx',
  'app/dashboard/cierre-contable/page.tsx',
  'app/dashboard/tesoreria/conciliacion/page.tsx',
  'app/dashboard/admin/page.tsx',
  'app/dashboard/clientes/page.tsx',
  'app/dashboard/fiscal/modelo-347/page.tsx',
];

// Formularios de facturas, compras y cierre (bloque 6): se recorren las carpetas enteras para
// que un campo nuevo sin nombre accesible también haga fallar la prueba.
const CARPETAS_FORMULARIOS = [
  'app/dashboard/facturas',
  'components/ventas',
  'app/dashboard/compras',
  'components/compras',
  'components/lector',
  'app/dashboard/contabilidad/cierre-ejercicio',
];
const FICHEROS_SUELTOS = ['components/CobrosFactura.tsx'];

function ficherosTsx(rel) {
  return readdirSync(path.join(raiz, rel), { withFileTypes: true }).flatMap((e) => {
    const hijo = `${rel}/${e.name}`;
    if (e.isDirectory()) return ficherosTsx(hijo);
    return e.name.endsWith('.tsx') ? [hijo] : [];
  });
}

const FORMULARIOS = [...CARPETAS_FORMULARIOS.flatMap(ficherosTsx), ...FICHEROS_SUELTOS];

const nombreAttr = (a) => (a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier' ? a.name.name : null);
const literal = (a) => (a.value && a.value.type === 'Literal' ? String(a.value.value) : null);

// Regla mínima: todo input/select/textarea visible necesita aria-label, aria-labelledby,
// estar dentro de un <label> o tener un id que use algún htmlFor del mismo fichero
// (un id calculado se da por bueno). El placeholder no cuenta como nombre.
const reglaCampoSinNombre = {
  create(context) {
    const ids = [];
    const htmlFor = new Set();
    return {
      JSXAttribute(n) {
        if (nombreAttr(n) !== 'htmlFor') return;
        const v = literal(n);
        if (v !== null) htmlFor.add(v);
      },
      JSXOpeningElement(n) {
        if (n.name.type !== 'JSXIdentifier' || !['input', 'select', 'textarea'].includes(n.name.name)) return;
        const attrs = n.attributes.filter((a) => a.type === 'JSXAttribute');
        const tipo = attrs.find((a) => nombreAttr(a) === 'type');
        if (tipo && ['hidden', 'submit', 'button', 'reset'].includes(literal(tipo) ?? '')) return;
        if (attrs.some((a) => ['aria-label', 'aria-labelledby'].includes(nombreAttr(a)))) return;
        if (n.attributes.some((a) => a.type === 'JSXSpreadAttribute')) return;
        for (let p = n.parent?.parent; p; p = p.parent) {
          if (p.type === 'JSXElement' && p.openingElement.name.name === 'label') return;
        }
        const id = attrs.find((a) => nombreAttr(a) === 'id');
        if (id) {
          ids.push({ n, valor: literal(id) });
          return;
        }
        context.report({ node: n, message: `<${n.name.name}> sin nombre accesible` });
      },
      'Program:exit'() {
        for (const { n, valor } of ids) {
          if (valor === null || htmlFor.has(valor)) continue;
          context.report({ node: n, message: `<${n.name.name} id="${valor}"> sin <label htmlFor>` });
        }
      },
    };
  },
};

test('los campos señalados y los de facturas, compras y cierre tienen nombre accesible (no basta el placeholder)', () => {
  const linter = new Linter();
  const config = [
    {
      files: ['**/*.ts', '**/*.tsx'],
      languageOptions: {
        parser: require('@typescript-eslint/parser'),
        ecmaVersion: 'latest',
        sourceType: 'module',
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
      plugins: { local: { rules: { 'campo-sin-nombre': reglaCampoSinNombre } } },
      rules: { 'local/campo-sin-nombre': 'error' },
    },
  ];
  const fallos = [];
  for (const rel of [...SENALADOS, ...FORMULARIOS]) {
    const codigo = readFileSync(path.join(raiz, rel), 'utf8');
    const mensajes = linter.verify(
      codigo,
      config,
      { filename: rel, allowInlineConfig: false },
    );
    for (const m of mensajes) fallos.push(`${rel}:${m.line} ${m.message}`);
  }
  assert.deepEqual(fallos, []);
});

// jsx-a11y/recommended sobre la configuración del proyecto (eslint.config.mjs), con
// opciones más estrictas en label-has-associated-control.
// - label-has-associated-control: profundidad 4 (texto en <span><span>) y los
//   componentes propios que pintan un campo.
// - no-autofocus queda fuera: el foco inicial de diálogos y buscadores es deliberado.
const A11Y = [
  ...new FlatCompat({ baseDirectory: raiz }).extends('plugin:jsx-a11y/recommended'),
  {
    rules: {
      'jsx-a11y/label-has-associated-control': [
        'error',
        { assert: 'either', depth: 4, controlComponents: ['SelectAnio', 'BuscadorTercero'] },
      ],
      'jsx-a11y/no-autofocus': 'off',
    },
  },
];

test('jsx-a11y/recommended no da errores en app, components y lib', async () => {
  const eslint = new ESLint({ cwd: raiz, overrideConfig: A11Y });
  const config = await eslint.calculateConfigForFile(path.join(raiz, SENALADOS[0]));
  for (const regla of [
    'jsx-a11y/label-has-associated-control',
    'jsx-a11y/click-events-have-key-events',
    'jsx-a11y/no-static-element-interactions',
    'jsx-a11y/no-noninteractive-element-interactions',
  ]) {
    const nivel = config.rules?.[regla]?.[0] ?? config.rules?.[regla];
    assert.ok(nivel === 'error' || nivel === 2, `${regla} debería estar en error (está en ${JSON.stringify(nivel)})`);
  }
  const resultados = await eslint.lintFiles(['app', 'components', 'lib']);
  const fallos = resultados.flatMap((r) =>
    r.messages
      .filter((m) => m.ruleId?.startsWith('jsx-a11y/') && m.severity === 2)
      .map((m) => `${path.relative(raiz, r.filePath)}:${m.line} ${m.ruleId}`),
  );
  assert.deepEqual(fallos, []);
});
