# Feuille de route — au niveau d'Ableton Live et de Logic Pro

Établie le 03/12/2026 à partir des deux comparatifs fonction par fonction :

- [KHMP face à Ableton](https://claude.ai/artifact/7nr72iDJEJo6ze765ZPERf)
- [KHMP face à Logic](https://claude.ai/artifact/WzHm4vVhrJNJ6kKD3G2owh)

Point de départ : version 0.20.0. Elle reprend tous les manques et toutes les fonctions partielles des deux comparatifs.

## Comment la suivre

- Chaque version a sa branche (`vNN`) et sa PR. Quand une fonction est livrée (code, cas de QA, textes en trois langues, CI verte), on coche sa case **dans la même PR** et on note la version (par exemple « fait en 0.21.0 »).
- Une fonction abandonnée ou repoussée reste dans la liste, barrée ou déplacée, avec une ligne qui dit pourquoi.
- Le statut de chaque version : `à faire`, `en cours`, `livrée (0.NN.0, date)`.
- Tailles estimées : **M** une à deux semaines, **L** davantage.

## Ordre et raisons

1. Mixage et effets d'abord : ils améliorent chaque morceau, y compris les anciens.
2. Vue Session et racks : l'identité d'Ableton.
3. Accompagnement et voix : les forces propres de Logic, que la V20 aide à rattraper.
4. Connexions et moteur : la scène et les gros projets.
5. Écriture et formats : en dernier.

---

## V21 · Mixage de pro — M — livrée (0.21.0, 03/12/2026)

- [x] Égaliseur paramétrique 8 bandes, courbe et analyseur en direct — fait en 0.21.0
- [x] Compresseur de bus (type « glue ») — fait en 0.21.0
- [x] Compresseur multibande — fait en 0.21.0
- [x] Gate / expandeur — fait en 0.21.0
- [x] Limiteur placé où l'on veut dans une chaîne — fait en 0.21.0
- [x] Utilitaire : gain, mono, inversion de phase, largeur — fait en 0.21.0
- [x] Groupes de pistes repliables et imbriqués, avec leur tranche — fait en 0.21.0
- [ ] Dossiers et piles de pistes (sommation) — repoussé : les groupes repliables couvrent la sommation, mais il n'y a pas encore de piles de prises ni de piles d'instruments
- [x] Couleurs de piste au choix — fait en 0.21.0
- [x] Faders VCA — repoussé en 0.21.0, fait en 0.39.0 (V39 : tranche VCA, pistes, bus et groupes, coupure, report dans les faders)
- [x] Vumètres RMS et LUFS pendant la lecture — fait en 0.21.0

## V22 · Effets de studio — M — livrée (0.22.0, 03/12/2026)

- [x] Saturation avancée et simulations d'amplis / pédales — fait en 0.22.0
- [x] Réverb à convolution (réponses impulsionnelles) — fait en 0.22.0
- [x] Échos à bande et ping-pong — fait en 0.22.0
- [x] Chorus d'ensemble, flanger — fait en 0.22.0
- [x] Assistant de mastering — fait en 0.22.0
- [x] Compensation de latence sur tout le mixage — fait en 0.22.0

## V23 · Vue Session et Live Loops — L — livrée (0.23.0, 03/12/2026)

- [x] Grille de clips indépendante de l'arrangement, glisser d'une vue à l'autre — fait en 0.23.0
- [x] Enchaînements automatiques (follow actions) — fait en 0.23.0
- [x] Modes de lancement : gate, bascule, répétition, legato — fait en 0.23.0
- [x] Tempo et signature portés par une scène — fait en 0.23.0
- [x] Enregistrer une performance Session dans l'arrangement — fait en 0.23.0

## V24 · Racks et batterie — L — livrée (0.24.0, 03/12/2026)

- [x] Pads avec leur chaîne d'instrument et d'effets (Drum Rack / Drum Machine Designer), groupes d'étouffement — fait en 0.24.0
- [x] Racks à chaînes parallèles avec 8 macros, préréglages de rack — fait en 0.24.0
- [x] Sampler complet : one-shot, découpage, warp, enveloppes (Simpler / Quick Sampler) — fait en 0.24.0
- [x] Modulateurs LFO et enveloppes branchables sur tout réglage — fait en 0.24.0 (volume, pan, filtre, réglages des effets et macros ; les réglages internes de l'instrument : coupure et hauteur ajoutées en 0.25.0)

## V25 · Synthés et bibliothèque — L — livrée (0.25.0, 03/12/2026)

- [x] Synthé wavetable — fait en 0.25.0 (six tables, position et balayage, unisson jusqu'à 7 voix)
- [x] Synthé granulaire — fait en 0.25.0 (quatre sources d'usine ou son propre son)
- [x] Synthé à modélisation physique — fait en 0.25.0 (six matières, synthèse modale)
- [x] Orgue et piano électrique modélisés — fait en 0.25.0 (orgue à tirettes avec percussion et cabine, piano à lames)
- [x] Bibliothèque de boucles — fait en 0.25.0 (27 boucles de notes, calées dans la tonalité ; pas de boucles audio enregistrées)
- [x] Navigateur de sons avec tags et recherche par ressemblance — fait en 0.25.0 (ressemblance calculée sur les réglages, pas sur l'écoute)

## V26 · Accompagnement intelligent — L — livrée (0.26.0, 03/12/2026)

- [x] Piste d'accords, remplie à la main (V26 : grille d'un trait ou mesure par mesure, anglais ou solfège, renversements)
- [x] Accords reconnus dans une chanson (suite de la V20) (V26 : « Vers la piste d'accords » depuis l'analyse piano ou guitare, et « Reconnaître depuis mes pistes »)
- [x] Batteur virtuel qui suit le morceau (style, intensité, complexité) (V26 : 6 styles, roulements et crash de phrase)
- [x] Bassiste virtuel qui suit les accords (V26 : 5 styles, approche chromatique)
- [x] Pianiste virtuel qui suit les accords (V26 : 5 styles, conduite des voix)
- [x] Variations régénérables, parties modifiables dans le piano roll (V26 : « Autre version », clips ordinaires d'une phrase)

## V27 · Voix et audio fin — L — livrée (0.27.0, 03/12/2026)

- [x] Notes d'une voix enregistrée affichées et éditables (hauteur, durée, vibrato), type Flex Pitch (V27 : onglet « Notes de la voix », glisser par demi-ton, recaler la justesse, son d'origine gardé)
- [x] Marqueurs de warp à la main, transitoires visibles (V27 : onglet « Warp », repères glissés ou au clavier, « Caler les attaques »)
- [x] Choix de l'algorithme d'étirement (batterie, tonal, complexe) (V27 : par clip)
- [x] Consolider une sélection en audio (V27 : clips audio d'une piste, ou instrument vers une nouvelle piste audio)
- [x] Enveloppes de clip (V27 : volume, onglet « Enveloppe »)
- [x] Vocoder, transformateur de voix, dé-esseur (V27 : menu « Voix » des effets)

## V28 · MIDI créatif — M — livrée (0.28.0, 03/12/2026)

- [x] Groove pool, groove tiré d'un clip (V28 : menu « Groove » d'un clip, 9 grooves fournis, groove tiré de notes, d'une batterie ou d'un son enregistré, dosage, « Appliquer pour de bon »)
- [x] Capture MIDI après coup (V28 : bouton ⊕ et Maj+R, à l'arrêt ou pendant la lecture, batterie comprise)
- [x] Outils MIDI qui génèrent ou transforment : strum, rythmes, variations, Chord Trigger, randomizer (V28 : menu « Outils MIDI » du piano roll, accord mémorisé avec « Mémoriser »)
- [x] Séquenceur pas à pas pour toutes les pistes (V28 : vue « Pas à pas » des pistes d'instrument, la batterie l'avait déjà)
- [x] MPE (V28 : bend, pression et glisse par note, enregistrés dans la note et rejoués)
- [x] Plusieurs instruments depuis un clavier (canaux, zones, armement multiple) (V28 : bouton ● d'armement, fenêtre « Entrée MIDI »)
- [x] Assignation MIDI de n'importe quel réglage (V28 : mixeur, effets de toutes les tranches, réglages des instruments)

## V29 · Connexions — M — livrée (0.29.0, 03/12/2026), sauf Ableton Link

- [x] Sortie MIDI vers un synthé ou le DGX-670, instrument externe (V29 : section « Instrument externe » de la fenêtre MIDI d'une piste ; port, canal, son et banque, son interne en option, réglage du retard)
- [x] Horloge MIDI maître et esclave (V29 : fenêtre « Connexions », donner le tempo ou suivre une horloge reçue, départ, arrêt et position)
- [ ] Ableton Link (version bureau) — reporté : il faut un module natif (bibliothèque Link en C++) compilé pour chaque système, impossible à construire et à vérifier ici sans un second appareil Link sur le même réseau ; l'horloge MIDI couvre la synchronisation en attendant
- [x] Profils de surfaces de contrôle (Launchpad, Launchkey, Push, APC) (V29 : reconnus par leur nom ou choisis à la main ; pads = cases de la vue Live, voyants allumés)
- [x] Télécommande depuis une tablette (V29 : version bureau, page servie sur le réseau local avec un code ; dans le navigateur, une autre fenêtre)
- [x] Piste vidéo (V29 : bouton « 🎬 Vidéo », fenêtre flottante calée sur la tête de lecture, départ réglable, extraire le son)

## V30 · Moteur et plateformes — L — livrée en partie (0.30.0, 03/12/2026)

- [x] Calcul audio réparti sur plusieurs cœurs (V30 : « Alléger le projet » gèle les pistes choisies toutes en même temps, pistes séparées calculées en parallèle, en plus de l'export des gros projets de la V18 ; la lecture en direct reste calculée sur un seul fil, c'est une limite du navigateur : on l'allège en gelant)
- [ ] VST3 et plugins sous Windows — reporté : il faut un module natif Windows (hôte VST3 en C++, comme celui des Audio Units du Mac) construit et vérifié sur un vrai PC avec de vrais plugins ; rien de cela n'est disponible ici
- [ ] Installateurs signés — préparé (V30) : la construction signe dès que les certificats sont dans les secrets du dépôt (voir `docs/SIGNATURE.md`) ; il faut que le propriétaire achète les certificats Apple et Windows
- [x] Mise à jour automatique (V30 : menu « Mises à jour… » de la version bureau, vérification au démarrage, rien sans accord ; Windows et Linux s'installent seuls, le Mac non signé ouvre la page de la nouvelle version)

## V31 · Écriture et formats — M — livrée (0.31.0, 03/12/2026), sauf Dolby Atmos

- [x] Changements de signature en cours de morceau (V31 : bouton « 4/4＋ », repères dans la règle ; barres, grille, métronome, position, boucle, export et MIDI suivent, notes inchangées)
- [x] Partition des pistes d'instrument, export PDF et MusicXML (V31 : fenêtre « Partition… », choix des pistes, grand-portée pour le piano, PDF A4 et MusicXML 4.0 ; notes arrondies à la double-croche)
- [x] Alternatives de piste (V31 : « Versions de la piste… », copie ou version vide, renommer, supprimer, badge dans l'en-tête, un Ctrl+Z par geste)
- [ ] Dolby Atmos et surround (priorité faible) — reporté : le navigateur ne sort que la stéréo de façon fiable et le rendu Atmos demande les outils de Dolby (renderer, format ADM BWF) ; rien ici ne permet de l'écouter ni de le vérifier

---

## Demandes du propriétaire hors de cette liste

- [x] Écran d'ouverture animé, dans l'esprit d'Apple — fait en 0.32.0 (V32)
- [x] Vrais menus du système dans la version bureau (barre de menus du Mac, menu du Dock, barre de la fenêtre sous Windows et Linux), en trois langues — fait en 0.33.0 (V33)
- [x] Séparation des pistes (Demucs) bien plus rapide dans la version bureau, par le moteur natif — fait en 0.34.0 (V34)
- [x] « Ajouter au morceau » juste sous chaque résultat d'analyse (Basse, Piano, Guitare, Chant → notes) — fait en 0.35.0
- [x] Corrections des tests sur le Mac : plafond exact du limiteur sur le général, noms d'accords sans espace (« Lam »), message du modèle Demucs en version bureau — fait en 0.35.1
- [x] Télécommande : QR code dans Connexions pour l'ouvrir depuis le téléphone, code compris — fait en 0.35.1
- [x] V37 · Télécommande 2 : onglets Live, Mixeur (vumètres, solo, panoramique, général), Jouer (clavier et pads au doigt, enregistrés avec ●), Repères ; tempo −/+ et Tap, boucle, annuler — fait en 0.37.0 (choix du propriétaire, 09/12/2026)
- [x] Télécommande 2.1 : tout l'écran du téléphone utilisé (plus rien sous les onglets), icônes dessinées, tempo glissé au doigt, mixeur en dB, pads colorés, clavier sur deux rangées, liaison perdue signalée — fait en 0.37.1 (demande du propriétaire, 09/12/2026)
- [x] Boucle de section sans claquement (la section d'avant ne déborde plus sur le début de la boucle) — fait en 0.38.1 (bug trouvé en faisant la musique du Trône vacant)
- [x] V38 · Musique de jeu : export en boucle parfaite (queue reportée sur le début), Ogg Vorbis, un fichier par section entre repères ; moteur de bruit et 9 bruitages ; balafon, kalimba, mbira et saxophone ténor enregistrés (VCSL, domaine public) — fait en 0.38.0 (choix du propriétaire « Tout en V38 », 09/12/2026, d'après la musique du Trône vacant). Kora et djembé : aucun enregistrement libre trouvé
- [x] V39 · Kora et djembé, et écarts restants du comparatif Ableton / Logic du 10/12/2026 : kora modélisée (aucun enregistrement libre note par note), kit de 16 djembés enregistrés (82 frappes CC0, freesound) ; articulations au choix sur une même piste d'orchestre (tenu, staccato, pizzicato, trémolo, sourdine, avec interrupteurs au clavier) ; faders VCA ; capture audio après coup (la capture MIDI existait depuis la V28) — fait en 0.39.0 (« Oui vas y » du propriétaire, 10/12/2026). Hors de portée ici : Ableton Link, VST3, signature des installateurs, Dolby Atmos
- [x] V36 · Vrais instruments : orchestre enregistré en plusieurs nuances (cordes dont trémolo, cuivres dont sourdine et staccato, bois dont piccolo et staccato, harpe, contrebasse jazz, timbales, claviers de percussion, cloches, piano droit), 27 instruments du domaine public, téléchargés à la demande — fait en 0.36.0 (choix du propriétaire après la comparaison du 09/12/2026)
- [x] V40 · Assistant d'aide intégré (bouton 💬) : répond hors ligne, sans clé ni serveur, dans les trois langues, à partir d'une base de réponses relue sur le README — fait en 0.40.0 ; fiabilisé en 0.40.1 (libellés vérifiés par test, recherche sur le texte entier, mesure sur questions inédites)
