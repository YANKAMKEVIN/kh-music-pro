/** Règles d'architecture : pas de cycle d'exécution, et des couches qui ne remontent pas. */
module.exports = {
  forbidden: [
    {
      name: 'pas-de-cycle',
      comment: 'Un cycle d’imports d’exécution rend l’ordre de chargement fragile.',
      severity: 'error',
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
    },
    {
      name: 'model-ne-connait-pas-audio-ni-ui',
      comment: 'Le modèle de données reste pur : il ne dépend ni du moteur ni de l’interface.',
      severity: 'error',
      from: { path: '^src/model/' },
      to: { path: '^src/(audio|ui|analysis)/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'audio-ne-connait-pas-ui',
      comment: 'Le moteur audio ne dépend pas de l’interface.',
      severity: 'error',
      from: { path: '^src/audio/' },
      to: { path: '^src/ui/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'analysis-ne-connait-pas-ui',
      severity: 'error',
      comment: 'ui/dom.ts est une boîte à outils commune (h, toast, slider) : elle reste permise. Le reste est à déplacer (voir .dependency-cruiser-known-violations.json).',
      from: { path: '^src/analysis/' },
      to: { path: '^src/ui/(?!dom\\.ts)', dependencyTypesNot: ['type-only'] },
    },
  ],
  options: {
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: false,
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '^src/i18n/' },
  },
};
