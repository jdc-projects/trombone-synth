import { node } from '@trombone-synth/eslint-config/node';
import playwright from 'eslint-plugin-playwright';
import { defineConfig } from 'eslint/config';

export default defineConfig(node(import.meta.dirname), {
  files: ['**/*.spec.ts'],
  extends: [playwright.configs['flat/recommended']],
  rules: { 'vitest/expect-expect': 'off', 'vitest/valid-expect': 'off' },
});
