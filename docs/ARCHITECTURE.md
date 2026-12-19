# Architecture de KH Music Pro

Document court, tenu à jour avec les règles que la CI vérifie. Le détail des fichiers est dans `docs/PASSATION.md` (section 2).

## Les couches

```
types.ts ── model/ ─────────── données et logique pure (projet, notes, accords, groove…)
              ▲
         audio/ , analysis/ ──── moteur sonore et analyse (Web Audio, Workers)
              ▲
         actions/ , input.ts ─── gestes de l'utilisateur, jeu en direct, MIDI
              ▲
         ui/ , main.ts ───────── interface (DOM sans framework), démarrage
```

Une flèche = « peut importer ». Rien ne remonte.

## Ce que la CI refuse (`npm run check`)

| Contrôle | Commande | Règle |
|---|---|---|
| Types | `npm run typecheck` | TypeScript strict, zéro erreur |
| Style utile | `npm run lint` | ESLint : variables inutilisées, `prefer-const`, `===` ; `any` signalé |
| Taille | `npm run check:size` | 400 lignes au plus par fichier (exceptions chiffrées dans `scripts/check-size.mjs`, qui ne peuvent que baisser) |
| Architecture | `npm run check:arch` | aucun cycle d'imports d'exécution ; `model/` ne dépend ni de `audio/`, ni de `ui/`, ni de `analysis/` ; `audio/` ne dépend pas de `ui/` ; `analysis/` ne dépend pas de `ui/` (sauf `ui/dom.ts`) |
| QA | `npm run check:qa` | parties de `qa/parts` numérotées, lanceur en dernier, 400 lignes au plus, identifiants de cas uniques |
| Tests | `npm run test:cov` | 443 tests unitaires, avec un plancher de couverture qui ne doit que monter |

## Dettes connues, listées et surveillées

- `analysis/vx-tempo.ts`, `analysis/poly/index.ts` : fichiers d'interface rangés dans `analysis/`. Ils importent `ui/library`, `ui/editor`, `ui/band`. Trois violations figées dans `.dependency-cruiser-known-violations.json` : on peut les retirer, jamais en ajouter. La suite : les déplacer dans `ui/analysis/`.
- `store.ts` est importé par 75 fichiers et `emit()` redessine toute l'interface : la prochaine grande étape est un redessin par vue.
- Couverture unitaire : 36 % des lignes. L'interface est couverte par la QA de bout en bout (`qa/run.cjs`, environ 840 cas), pas par les tests unitaires.
- La campagne de QA est découpée en 37 parties (`qa/parts/`, `npm run check:qa`), mais elles partagent encore une seule portée : `qa/run.cjs` les assemble. Étape suivante : de vrais modules avec un état partagé explicite.

## Accessibilité

Le cas de QA `AY01` passe axe-core (WCAG 2.1 AA + bonnes pratiques) sur la vue principale, les trois onglets et les fenêtres principales : zéro violation exigée. Outils à la main : `qa/a11y/audit.cjs` (audit de toutes les fenêtres, `PHONE=1` pour le téléphone), `qa/a11y/probe.cjs` (cibles trop petites, éléments sans nom), `qa/a11y/tab.cjs` (parcours au clavier). Se lancent avec `bash qa/with-server.sh node qa/a11y/<outil>.cjs`.
