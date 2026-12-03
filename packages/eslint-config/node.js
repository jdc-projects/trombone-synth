import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export const ignores = globalIgnores([
  'dist/**',
  '.next/**',
  'coverage/**',
  'reports/**',
  '.stryker-tmp/**',
  'next-env.d.ts',
  'generated/**',
  '**/.generated/**',
]);

export const testRules = {
  files: ['**/*.{test,spec}.{ts,tsx}'],
  ...vitest.configs.recommended,
};

/** @param {string} rootDir */
export function node(rootDir) {
  return defineConfig(
    ignores,
    js.configs.recommended,
    tseslint.configs.strictTypeChecked,
    {
      languageOptions: {
        globals: globals.node,
        parserOptions: { projectService: true, tsconfigRootDir: rootDir },
      },
      rules: {
        // NestJS modules are empty decorated classes.
        '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      },
    },
    { files: ['**/*.{js,mjs}'], extends: [tseslint.configs.disableTypeChecked] },
    testRules,
    prettier,
  );
}
