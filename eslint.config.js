import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['**/node_modules/', '**/dist/', '**/coverage/', '.agents/', '.history/', 'openspec/', 'web/.next/']),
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
    // Plain JS config files aren't in any tsconfig, so skip type-aware rules for them.
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
