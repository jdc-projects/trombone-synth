import prettier from 'eslint-config-prettier';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import { defineConfig } from 'eslint/config';

import { ignores, testRules } from './node.js';

// core-web-vitals carries the React Compiler lints via eslint-plugin-react-hooks.
export const next = defineConfig(ignores, nextVitals, nextTypescript, testRules, prettier);
