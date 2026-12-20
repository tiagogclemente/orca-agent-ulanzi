import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/*.ulanziPlugin/plugin/**', 'coverage/**', 'out/**', '**/.orca/**'],
  },
  js.configs.recommended,
  {
    // Orca plugin A is plain ESM that runs in Orca's worker (Node)
    files: ['orca-plugin/**/*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
      },
    },
  },
  ...tseslint.configs.recommended,
  {
    // The Ulanzi Studio plugin's sources: plain ESM run on Ulanzi Studio's Node
    files: ['packages/ustudio-plugin/src/*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
      },
    },
  },
  {
    // core is pure logic: no deck drivers, no image rasteriser
    files: ['packages/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@resvg/*', 'ws', '@orca-agent-deck/ulanzi-service'],
              message: 'core is pure logic',
            },
          ],
        },
      ],
    },
  },
);
