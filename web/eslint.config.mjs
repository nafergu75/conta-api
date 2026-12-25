// Configuración plana de ESLint 9 (ESLint 10 ya no lee .eslintrc).
// FlatCompat traduce las configuraciones de Next y jsx-a11y, que siguen en el formato antiguo.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: ['.next/', 'node_modules/', 'playwright-report/', 'test-results/'] },
  ...compat.extends('next/core-web-vitals', 'plugin:jsx-a11y/recommended'),
  // Sin esto ESLint 9 se salta los .jsx (next lint los revisaba).
  { files: ['**/*.jsx'] },
];

export default config;
