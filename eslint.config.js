import js from '@eslint/js';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import { defineConfig, globalIgnores } from 'eslint/config';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/coverage/',
    '.agents/',
    '.history/',
    'openspec/',
    // Next's build output and its generated type file.
    'web/.next/',
    'web/next-env.d.ts',
    'studio/.next/',
    'studio/.next-wifi/',
    'studio/certs/',
    'studio/next-env.d.ts',
    // Playwright output.
    'web/test-results/',
    'web/playwright-report/',
    'web/blob-report/',
    'studio/test-results/',
    'studio/playwright-report/',
    'studio/blob-report/',
    // Generated from api/openapi.yaml; never edited by hand.
    'packages/api-client/src/gen/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  // SonarSource's curated rule set. To turn a rule off, add a comment saying why.
  sonarjs.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // Next's rules (React, hooks, imports, accessibility, Core Web Vitals) for the two Next apps
    // and the React package they share.
    files: ['web/**/*.{ts,tsx}', 'studio/**/*.{ts,tsx}', 'packages/post-markdown/**/*.{ts,tsx}'],
    extends: [nextCoreWebVitals],
    settings: {
      next: { rootDir: ['web/', 'studio/'] },
    },
    rules: {
      // Next ships these as warnings, which leave `eslint .` at exit 0, so CI wouldn't enforce them.
      '@next/next/no-img-element': 'error',
      'jsx-a11y/alt-text': ['error', { elements: ['img'], img: ['Image'] }],
      // `const { node, ...rest } = props` is how a prop is left out of a spread.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
  {
    // Plain JS config files aren't in any tsconfig, so skip type-aware rules for them.
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
