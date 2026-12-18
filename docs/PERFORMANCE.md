# Performance du moteur audio

Mesures faites le 18/12/2026 avec `bash qa/with-server.sh node qa/bench/cout-effets.cjs` (résultats complets dans `qa/bench/cout-effets.json`).
Principe : un morceau de démonstration d'une seule piste est rendu 4 s hors-ligne ; le chiffre est la part d'**un cœur** que cela demande (100 % = exactement le temps réel). Mesure indicative : elle dépend de la machine (ici, un serveur Linux à 4 cœurs, sans carte son).

## Ce que disent les mesures

- **Les effets sont légers** : de 0,02 % (gain) à 4,2 % d'un cœur par exemplaire. Les trois plus lourds sont la réverb à convolution (4,2 %), le vocodeur (3,9 %) et la réverb (2,8 %). Un projet de 120 effets coûte donc de l'ordre de 60 % d'un cœur.
- **Les instruments pèsent plus que les effets** : une piste de synthé coûte 2,4 à 3,7 % d'un cœur en moyenne, mais les moteurs **granulaire** et **table d'ondes** montent à 10 à 50 % pour une seule piste (le pire : `gr_shimmer`, 51 %). Quarante pistes de ce genre dépassent largement la capacité d'un cœur, d'où les coupures du gros projet (40 pistes, 174 % d'un cœur en décembre).
- **Conséquence** : porter les effets en AudioWorklet ne résoudrait pas le problème de fond. Les gains viennent d'abord des voix des synthés granulaire et à table d'ondes (nombre de grains, d'oscillateurs d'unisson, durée des voix).

## Refaire la mesure

```bash
bash qa/with-server.sh node qa/bench/cout-effets.cjs
```

## Qualité du moteur (réglable)

Réglages audio → « Qualité du moteur » : **Normale** (son d'origine, par défaut) ou **Économe**. En mode économe, et seulement à l'écoute en direct, le synthé à table d'ondes plafonne l'unisson à 3 voix et le granulaire à 40 grains par seconde (niveau compensé automatiquement). Les exports gardent toujours le son complet. Le choix est retenu (`kh-quality`). Le changement de timbre n'a pas pu être écouté : à valider à l'oreille. Code : `src/audio/quality.ts`.
