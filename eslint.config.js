import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Garde-fous du code : erreurs réelles seulement (le style reste libre). Les règles « warn » ne bloquent pas.
export default tseslint.config(
  { ignores: ['dist/**', 'build/**', 'node_modules/**', 'public/**', 'qa/**', 'native/**', 'electron/**', 'tools/**', 'scripts/**', '*.cjs', '*.config.*'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/no-this-alias': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-non-null-assertion': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-console': 'off',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
    },
  },
);
