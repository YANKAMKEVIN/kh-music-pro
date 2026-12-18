import { defineConfig } from 'vitest/config';

// Tests unitaires de la logique pure (modèle de projet, temps, MIDI, sauvegarde…), sans navigateur.
// La QA de bout en bout reste dans qa/run.cjs (vrai navigateur).
export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
    testTimeout: 20000, // la couverture ralentit certains calculs (voix, rendu) sur les machines de la CI
    coverage: { provider: 'v8', include: ['src/**/*.ts'], exclude: ['src/i18n/**', 'src/main.ts', 'src/**/*.d.ts'], reporter: ['text-summary', 'json-summary'],
      // Plancher relevé le 18/12/2026 (44 % des lignes : l'interface est couverte par la QA de bout en bout, pas ici). Il ne doit que monter.
      thresholds: { lines: 43, statements: 43, functions: 58, branches: 80 } },
  },
});
