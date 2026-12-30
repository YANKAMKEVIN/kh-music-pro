![KH Music Pro](public/icon-192.png)

# KH Music Pro

Station de travail audio (DAW) dans le navigateur, pour composer, enregistrer, mixer et jouer en direct.
Interface en français, anglais et espagnol.

## Lancer

```bash
npm install
npm run dev
```

Puis ouvrir http://localhost:5173 (Chrome ou Edge conseillés ; Firefox fonctionne, sans MIDI selon les versions).

`npm run build` produit une version statique dans `dist/`, prête à être hébergée ou empaquetée (Electron / Tauri).

## Version 0.41.0 (30/12/2026)

- **L'assistant peut « Me le montrer »** : sous chaque réponse qui parle d'un bouton ou d'un onglet (enregistrer, exporter, tempo, boucle, langue, mixeur…), un bouton 👆 entoure le vrai bouton à l'écran, quelques secondes, avec un halo qui bat (sans animation si vous avez réduit les animations du système). Sur téléphone, le panneau se replie pour laisser voir, et si la cible est cachée l'assistant entoure le menu ☰.
- 1 cas de QA (BOT08) et 2 tests unitaires : la liste des cibles est vérifiée contre le code de l'application.

## Version 0.40.1 (30/12/2026)

- **Assistant d'aide plus fiable** après une critique sévère : sur 40 questions de musicien non prévues, il en réussissait moins de la moitié.
  - **Noms de boutons exacts** : les noms de menus et de boutons cités dans les réponses (« Import audio… », « Backing band », « Loops »…) étaient faux en anglais et en espagnol ; ils sont corrigés et un test les compare désormais aux textes réels de l'interface, dans les trois langues.
  - **Il lit aussi le texte entier des réponses**, pas seulement des mots-clés choisis à la main, et comprend bien plus de formulations (« ma batterie couvre la voix », « comment tout effacer et recommencer », « the kick is lost in the mix »).
  - **Mesure honnête** : sur 30 questions écrites après les réglages et jamais utilisées pour les régler, il en réussit environ trois sur quatre (23 sur 30) ; il était à 47 % avant. Les jeux de mesure sont dans `tests/unit/helpbot-*.ts` ; les questions qu'il manque servent à compléter la base.
- 8 tests unitaires de plus (libellés, évaluation, deux jeux de contrôle).

## Version 0.40.0 (29/12/2026)

- **Assistant d'aide** (bouton 💬, à gauche du « ? » dans la barre du haut ; dans ☰ sur téléphone) : on lui pose une question avec ses mots (« comment enregistrer ma voix ? », « mon micro ne marche pas », « how do I export an mp3? ») et il explique où cliquer, avec les raccourcis, des boutons « Voir aussi » et, pour les premiers pas, un bouton qui lance la visite guidée.
  - **Gratuit et privé** : aucune IA en ligne, aucune clé, aucun serveur. Il compare la question à une base de 43 réponses écrites à la main et relues sur ce README (`src/model/helpbot*.ts`) ; rien n'est envoyé, même hors ligne.
  - **Trois langues** : il répond dans la langue de l'application et comprend une question posée dans une autre langue.
  - **Il pardonne les fautes de frappe** (« exproter ») et **avoue quand il ne sait pas** : il propose des sujets, et un lien pour suggérer la question au projet (ouvre une demande GitHub préremplie, que vous relisez ; rien ne part sans votre clic). Limite assumée : ce n'est pas un modèle de langage, il ne comprend que les sujets de sa base ; une fonction nouvelle demande une nouvelle réponse (une réponse par fonction livrée, voir la règle dans `docs/PASSATION.md`).
  - Accessible : panneau non modal, journal annoncé aux lecteurs d'écran, Échap le ferme, zones tactiles de 44 px, audit axe vert.
- 7 cas de QA (BOT01 à BOT07) et 46 tests unitaires.

## Version 0.39.1 (19/12/2026)

- **Qualité du moteur** (Réglages audio) : « Normale » (le son d'origine, par défaut) ou « Économe », qui allège en direct les synthés à table d'ondes (3 voix superposées au plus) et granulaire (40 grains par seconde au plus) pour les ordinateurs modestes. Les exports gardent toujours le son complet.
- **Accessibilité** : titre principal, repères de la barre et ordre des titres corrigés ; un audit automatique (WCAG 2.1 AA) fait partie de la campagne de QA.
- Sous le capot : campagne de QA découpée en 38 parties, garde-fous d'architecture, plus de tests (couverture de 36 à 44 %), audit des dépendances.

## Version 0.39.0 (10/12/2026)

- **Kora** (menu Son, instruments africains) : cordes de nylon pincées sur une calebasse, calculées note par note de fa 1 à si 4 et jouables sur tout le clavier. Aucun enregistrement libre de kora note par note n'existe : la kora est **calculée** (cordes, deux pincements qui alternent, trois nuances, résonance de la calebasse), puis comparée à un enregistrement libre de kora jouée. C'est le seul instrument modélisé de la famille, et son nom le dit.
- **Djembés** (liste des kits) : 16 pads enregistrés sur de vrais djembés (basse, tonique, claqué, étouffé, rebords, roulements), deux à trois prises par pad qui alternent. 82 frappes du domaine public (CC0, freesound.org), chacune créditée.
- **Articulations sur une même piste** : une piste de cordes, de contrebasse, de cuivres ou de bois joue chaque note tenue, **staccato**, **pizzicato**, en **trémolo** ou **avec sourdine** (selon l'instrument), sans créer d'autre piste. Dans le piano roll, la liste « Articulation » change les notes choisies (une lettre les marque) ; au clavier, les touches les plus graves (do 0, do♯ 0…) changent l'articulation en jouant, comme dans les grandes bibliothèques d'orchestre.
- **Faders VCA** (mixeur, bouton « ＋ VCA ») : un fader qui monte ou baisse plusieurs pistes à la fois, ou les coupe toutes, sans faire passer leur son par un bus et sans bouger leurs propres faders. « Reporter » inscrit son niveau dans chaque piste et le remet à 100 %.
- **Capture audio après coup** : quand l'entrée audio est ouverte, la dernière minute est gardée en mémoire. Le bouton ⊕ « Capturer » (Maj+R) fait un clip de la dernière phrase chantée ou jouée au micro, même sans avoir enregistré ; chantée pendant la lecture, elle tombe à sa place dans le morceau. Le même bouton capture toujours les notes jouées au clavier.
- Vérifié par mesure : la réverb « Cathédrale » dure bien plus longtemps que « Salle » (5,4 s contre 2,2 s), et la porte de bruit coupe bien les silences d'une mélodie. Les écarts relevés lors du test de nuit venaient de la façon de mesurer.

## Version 0.38.1 (10/12/2026)

- **Boucle d'une section sans claquement.** Exportée en boucle pour jeu vidéo, une section commençait avec la fin de la section d'avant (note encore tenue, réverb), ce qui faisait un claquement à chaque reprise dans le jeu. Désormais, une boucle de section ne contient que ce qui commence dans la section, plus sa propre fin reportée sur son début.

## Version 0.38.0 (10/12/2026)

- **Musique de jeu vidéo.** Dans « Options d'export… » :
  - **Boucle pour jeu vidéo** : le fichier dure exactement la partie choisie, et la fin du son (réverb, notes qui sonnent encore) est reportée sur le début. La boucle tourne dans le jeu sans coupure ni clic.
  - **Ogg Vorbis**, le format qu'attendent Godot et Unity : le fichier relu fait exactement la durée du WAV, au sample près (il boucle juste), environ dix fois plus léger, sans saturation à la relecture. Aussi dans le menu ▾ : « Exporter en OGG ».
  - **Chaque section entre repères, un fichier par section** : une archive ZIP, chaque fichier nommé d'après son repère (« 01_Ecran_titre.wav »), utile pour un lot de bruitages ou les morceaux d'un niveau. Chaque fichier sort au **niveau d'export** choisi, réglable dans la même fenêtre.
- **Bruitages** : un nouveau moteur de bruit (blanc, rose ou brun), avec une bande qui suit la note jouée, un balayage à l'attaque et un niveau. 9 sons prêts à l'emploi : souffle, vent, élan d'arme, pluie, ressac, feu, pas, montée, impact.
- **Instruments africains enregistrés** (domaine public, VCSL) : **balafon** (trois nuances), **kalimba** du Kenya, **mbira** du Zimbabwe. Ces instruments ne sont pas accordés comme un piano : chaque note a été mesurée et réaccordée, à moins de 7 cents. Ainsi qu'un **saxophone ténor** enregistré, avec vibrato, qui tient les notes longues.
- Pas trouvé en enregistrement libre : kora et djembé. La harpe d'orchestre et les congas restent les plus proches.

## Version 0.37.1 (09/12/2026)

- **Télécommande 2.1 : tout l'écran du téléphone sert à jouer.** Sur un petit téléphone (Galaxy S24), le bas des pads passait sous les onglets et on ne pouvait pas faire défiler : désormais l'en-tête, le transport et les onglets restent en place, et le panneau du milieu prend toute la place qui reste (il défile seul quand il y a beaucoup de scènes ou de repères).
- **Icônes dessinées** à la place des symboles qui changeaient d'allure d'un téléphone à l'autre ; en-tête sur une seule ligne.
- **Tempo au doigt** : on glisse le doigt vers le haut ou le bas sur le BPM pour accélérer ou ralentir ; un toucher ouvre −, + et Tap ; un appui long sur − ou + fait défiler. Un glissé s'annule d'un seul coup.
- **Mixeur façon console** : chaque tranche prend toute la hauteur, avec son nom en haut, le volume **en dB**, un curseur cranté, une **crête** qui tient sur les vumètres ; un **double appui** sur le curseur le remet à 0 dB.
- **Pads colorés par famille** (grosses caisses, caisses claires, charleys, toms, cymbales, percussions), avec une onde qui part du doigt. Téléphone couché : deux rangées de huit pads.
- **Clavier sur deux rangées** quand le téléphone est tenu debout (l'octave du dessus en haut) ; la note jouée s'affiche sur la touche.
- **Liaison perdue** : l'écran reste en place, grisé, avec un bandeau, et revient tout seul ; une note tenue au moment de la coupure est relâchée dans l'application.

## Version 0.37.0 (09/12/2026)

- **Télécommande 2.** Le téléphone ou la tablette devient une vraie console, en quatre onglets :
  - **Live** : la grille des clips et des scènes, comme avant ;
  - **Mixeur** : vumètres qui bougent en direct, volume, muet, **solo**, **panoramique**, et le **volume général** ;
  - **Jouer** : on choisit une piste, puis on joue au doigt sur un **clavier** (plusieurs doigts, glissando, changement d'octave) ou sur **16 pads** de batterie. On joue plus fort en touchant vers le bas de la touche. Avec ● allumé, ce qu'on joue s'enregistre dans le morceau ;
  - **Repères** : retour au début et saut direct à chaque repère de la règle.
- En haut : position en mesures et temps, tempo avec **−/+** et **« Tap »** (taper le tempo en rythme), boucle, métronome, **annuler et rétablir**.
- L'écran du téléphone reste allumé tant que la télécommande est ouverte.

## Version 0.36.0 (09/12/2026)

- **Un orchestre enregistré, en plusieurs nuances.** 27 nouveaux instruments dans le menu Son, tous joués par de vrais musiciens (VS Chamber Orchestra, domaine public) :
  - cordes en ensemble (tenues, staccato, pizzicato, **trémolo**), violon solo, violoncelles, contrebasse à l'archet et **contrebasse jazz en pizzicato** ;
  - trompette (aussi **avec sourdine**), trombone, cor, tuba, et les **cuivres en staccato** ;
  - flûte, **piccolo**, clarinette, hautbois, basson, et les **bois en staccato** ;
  - harpe ;
  - percussions d'orchestre : **timbales, glockenspiel, xylophone, marimba, cloches tubulaires** ;
  - un **piano droit**, en trois nuances.
- Joué doucement, l'instrument prend l'enregistrement doux (plus sombre) ; joué fort, l'enregistrement fort. Jusqu'à 6 nuances pour le cor.
- Une note tenue plus longtemps que l'enregistrement continue sans trou : une partie stable du son boucle en douceur.
- Le glockenspiel, le xylophone et le piccolo sonnent à la note jouée (la partition les écrit une octave plus bas) ; les timbales, un peu désaccordées dans l'enregistrement, sont remises justes à la lecture.
- Chaque instrument n'est téléchargé que lorsqu'on le choisit (0,3 à 8 Mo), puis reste disponible hors ligne.

## Version 0.35.1 (09/12/2026)

Corrections trouvées en testant l'appli sur le Mac du propriétaire :
- **Limiteur sur le général : le plafond est maintenant exact.** Les effets du général passent tout au bout, après son filtre, son égaliseur, sa largeur et son limiteur de sécurité. Avant, ce limiteur de sécurité ajoutait 1,1 dB après eux, si bien qu'un plafond réglé à −6 dB sortait vers −4,9 dB. Mesuré : −12, −6 et −0,3 dB tombent juste.
- Sur une piste, le limiteur tient le niveau de cette piste. Ce qui vient après (volume, panoramique, traitement du général) peut encore faire monter les crêtes : pour fixer le niveau de sortie, mets le limiteur sur le général.
- Le limiteur et la porte de bruit prennent leurs réglages dès la première note, sans glisser depuis leur valeur par défaut.
- **Noms d'accords sans espace** : l'appli affiche « Lam », « Sol7 », comme on les tape dans la grille d'accords (« Lam Fa Do Sol »). Avant, elle écrivait « La m », que la grille refusait.
- **Séparation des pistes, version bureau** : la fenêtre dit que le modèle Demucs est déjà dans l'appareil, au lieu d'annoncer un téléchargement.
- **Mises à jour sur Mac** : si macOS dit que l'appli téléchargée « est endommagée », la fenêtre Mises à jour l'explique et donne la ligne à coller dans Terminal, avec un bouton « Copier ».
- **Télécommande sur téléphone : un QR code.** Dans Outils → Connexions, une fois la télécommande allumée, il suffit de viser l'écran avec l'appareil photo du téléphone : la télécommande s'ouvre avec le code déjà donné, sans rien taper. L'adresse et le code restent affichés en clair à côté.

## Version 0.35.0 (08/12/2026)

- **Du son à la séquence : « Ajouter au morceau » juste sous chaque résultat.** Après Basse, Piano, Guitare ou Chant → notes, le bouton apparaît directement sous la phrase « 854 notes, de Mi1 à Do4 ». Avant, il n'existait qu'en bas de la fenêtre, dans « Parties trouvées », et passait inaperçu.
- Après l'ajout, la ligne confirme « ✓ Ajoutée au morceau : une nouvelle piste en bas de la liste des pistes » et le bouton devient « Ajouter encore ». La fenêtre reste ouverte pour ajouter les autres parties ; le réglage du volume sur la vraie piste séparée s'affiche aussi à cet endroit.
- La batterie garde son bouton « Ajouter en piste de batterie ». La liste « Parties trouvées » reste en bas de la fenêtre.

## Version 0.34.0 (08/12/2026)

- **Séparation des pistes bien plus rapide dans la version bureau.** Demucs tourne maintenant avec le moteur natif de l'ordinateur, sur tous les cœurs du processeur, au lieu du moteur du navigateur. Le son séparé est le même (écart inaudible, mesuré). Sur un petit serveur à 4 cœurs, c'est 3 fois plus rapide. Sur un Mac récent, la séparation d'une chanson qui prenait plus d'une demi-heure doit tomber à quelques minutes.
- La fenêtre l'indique : « Séparation par Demucs (moteur natif)… », puis « Séparé par Demucs (moteur natif), en … s. ».
- Si le moteur natif n'est pas disponible (Mac Intel, par exemple) ou échoue, la séparation se fait comme avant, sans message d'erreur. La version web ne change pas.

## Version 0.33.2 (08/12/2026)

- **Du son à la séquence › Ajouter toutes les pistes** : le bouton affiche « Ajout en cours… » pendant le travail, puis la fenêtre se ferme sur le morceau où les pistes viennent d'arriver. Avant, la fenêtre restait ouverte devant les pistes et on croyait que rien ne s'était passé.
- Chaque piste séparée déjà ajoutée affiche « ✓ Dans le morceau ».
- Les messages de confirmation s'affichent au-dessus des fenêtres ouvertes. Avant, ils passaient dessous et restaient invisibles.

## Version 0.33.1 (07/12/2026)

Correctifs de la version bureau :
- **Fichier › Importer un son…, Importer un fichier MIDI… et Vidéo…** ouvrent bien le choix d'un fichier depuis la barre de menus du Mac (le système le refusait : le choix du menu n'était pas compté comme un geste de l'utilisateur).
- **Fichier › Exporter › Morceau en MP3** était absent du menu : il est revenu.
- Sur Mac, un clic dans la fenêtre agit même quand l'application n'était pas au premier plan (avant, ce premier clic ne faisait que l'activer).
- Un second lancement de l'application ramène la fenêtre déjà ouverte au lieu d'ouvrir une deuxième copie qui se disputait la sauvegarde.
- **Du son à la séquence** : on peut fermer la fenêtre pendant une séparation et continuer à travailler ; un indicateur « 🎧 Séparer les pistes · 42 % » en bas à gauche suit le calcul (le toucher rouvre la fenêtre), et un message « … est terminé » avec « Voir » arrive à la fin.
- Nouvelle vérification automatique : chaque commande de la barre de menus est choisie dans la vraie application de bureau et son effet vérifié, sous Linux et sur un vrai Mac à chaque version.

## Version 0.33.0 (07/12/2026)

**Vrais menus dans la version bureau** : sur Mac, la barre en haut de l'écran n'affiche plus les menus anglais par défaut, mais ceux de KH Music Pro, dans la langue de l'application (français, anglais, espagnol) : **KH Music Pro** (À propos, Rechercher les mises à jour, Réglages ⌘,), **Fichier** (Nouveau projet ⌘N, Ouvrir ⌘O, Projets récents, Enregistrer ⌘S, Enregistrer sous ⇧⌘S, Importer, Du son à la séquence, Vidéo, Exporter ▸ WAV, MP3, pistes séparées, MIDI, partition), **Édition** (Annuler, Rétablir, Couper, Copier, Coller, Dupliquer ⌘D, Scinder ⌘E, Supprimer, Tout sélectionner), **Piste** (nouvelles pistes, Dupliquer, Supprimer, Grouper ⌘G, Muet, Solo, Geler, Versions, Alléger le projet), **Transport** (Lecture/Pause, Arrêt, Retour au début, Enregistrer, Capturer, Boucle, Métronome, Décompte, Punch, tempo, signature, repère), **Présentation** (Éditeur ⌘1, Mixeur ⌘2, Live ⌘3, zoom, notes, plein écran), **Outils** (musiciens virtuels, boucles, partition, connexions, MIDI, réglages audio), **Fenêtre** et **Aide** (raccourcis clavier, visite guidée, signaler un problème). Chaque entrée montre son raccourci, se grise quand elle n'a pas de sens (Coller sans rien de copié, Scinder sans clip choisi) et se coche pour ce qui est allumé (Boucle, Métronome, Muet, onglet affiché). Dans un champ de texte, Annuler, Copier et Coller agissent sur le texte. Un clic droit sur l'icône du Dock propose Nouveau projet, Ouvrir, les projets récents, Lecture et Enregistrer. Sous Windows et Linux, la même barre s'affiche en haut de la fenêtre.

## Version 0.32.0 (04/12/2026)

**Écran d'ouverture animé**, dans l'esprit d'Apple : sur fond noir, un halo de couleur s'épanouit, le logo passe du flou au net, un reflet le balaie, puis « KH Music Pro » apparaît dessous ; l'application se dévoile ensuite en zoom léger et fondu (2 secondes en tout). Un toucher ou une touche le passe ; rechargée dans la même session, l'application s'ouvre sans attendre ; si le système demande moins d'animations, le logo reste fixe. La fenêtre d'accueil n'arrive qu'après.

## Version 0.31.0 (03/12/2026)

**Écriture et formats** :
- **Changer de signature en cours de morceau** : placez la tête de lecture dans la mesure voulue et touchez « 4/4＋ » (à côté de « ♩＋ ») ; choisissez 3/4, 6/8, 7/8… Un repère apparaît dans la règle (le toucher pour changer ou retirer). Les barres de mesure, la grille, le métronome, la position affichée, la boucle et l'export par mesures suivent ; les notes ne bougent pas. Le changement est écrit dans le fichier MIDI exporté et relu à l'import.
- **Partition** (menu d'export « Partition… », ou menu ⋯ d'une piste d'instrument) : les notes des pistes choisies sont gravées en partition (une portée, ou deux pour le piano quand la piste joue grave et aigu), avec tonalité, signatures et tempo. **PDF** pour imprimer (pages A4), **MusicXML** pour MuseScore, Sibelius, Finale ou Dorico. Les notes sont arrondies à la double-croche.
- **Versions d'une piste** (menu ⋯ d'une piste, « Versions de la piste… ») : gardez plusieurs versions du contenu d'une piste (une autre ligne de basse, une autre prise) et passez de l'une à l'autre ; seule la version choisie joue et s'exporte, le son, les effets et le mix restent les mêmes. Un badge « ⇄ » dans l'en-tête montre la version en cours.
- **Pas encore** : Dolby Atmos et surround (voir la feuille de route).

## Version 0.30.0 (03/12/2026)

**Moteur et plateformes** :
- **Alléger le projet** (menu ⚙ Réglages) : cochez les pistes d'instrument à geler (les plus lourdes, celles qui ont des réverbs ou des plugins, sont cochées d'office). Elles sont rendues en audio **toutes en même temps, sur plusieurs cœurs** de l'ordinateur ; la lecture devient plus légère. Un seul Ctrl+Z annule, « Tout dégeler » revient en arrière.
- **Pistes séparées** : plusieurs pistes calculées en même temps (jusqu'à 4), l'export est plus rapide.
- **Mises à jour** (version bureau, menu ⚙ Réglages) : l'application vous dit quand une nouvelle version sort (au démarrage, si vous le laissez faire, ou à la demande). Rien ne se télécharge sans votre accord ; sur Windows et Linux elle s'installe au redémarrage. Sur Mac, tant que l'installateur n'est pas signé par Apple, le bouton ouvre la page de la nouvelle version.
- **Signature des installateurs** : prête à l'emploi dès que les certificats existent (voir `docs/SIGNATURE.md`).
- **Pas encore** : plugins VST3 sous Windows (voir la feuille de route).

## Version 0.29.0 (03/12/2026)

**Connexions** :
- **Instrument externe** (fenêtre « Entrée et sortie MIDI » du menu ⋯ d'une piste d'instrument) : la piste joue un synthé ou un clavier comme le DGX-670 par sa prise MIDI.
  - On choisit la **sortie**, le **canal**, le **son** (1 à 128) et la **banque** ; le son est renvoyé à chaque départ.
  - Les notes partent à l'heure exacte du morceau ; à l'arrêt, tout est coupé. « Son interne aussi » double avec le son de l'application. Un **retard** (en ms) recale un appareil lent.
  - Jouer au clavier sur la piste joue l'instrument externe en direct (pitch bend et pédale compris).
- **Connexions** (menu ⚙ Réglages) :
  - **Horloge MIDI** : « Donner le tempo » fait suivre une boîte à rythmes ou un séquenceur (départ, arrêt, position) ; « Suivre une horloge reçue » cale le tempo et la lecture sur un autre appareil.
  - **Surfaces de contrôle** : Launchpad, Launchkey, APC mini et Push sont reconnus. Leurs pads lancent les cases de la vue Live et s'allument (clip présent, en attente, en lecture) ; les boutons de scène lancent les scènes. Un appareil inconnu peut recevoir un profil à la main.
  - **Télécommande** : dans la version bureau, une tablette ou un téléphone sur le même Wi‑Fi ouvre l'adresse affichée et tape le code. On y retrouve lecture, arrêt, enregistrement, tempo, les scènes, la grille des clips, le volume et le muet de chaque piste. Dans le navigateur, la télécommande s'ouvre dans une autre fenêtre.
- **Vidéo** (bouton « 🎬 Vidéo ») : une vidéo s'affiche dans une fenêtre flottante et suit la tête de lecture. On règle son départ dans le morceau, on agrandit ou masque la fenêtre, et **« Extraire le son »** pose sa bande son sur une nouvelle piste audio, au bon endroit.
- **Pas encore** : Ableton Link (voir la feuille de route).

## Version 0.28.0 (03/12/2026)

**MIDI créatif** :
- **Groove** (menu « ≈ Groove » d'un clip de notes ou de batterie) : donne au clip la mise en place d'un style sans déplacer ses notes.
  - 9 grooves fournis : swing léger à ternaire, swing aux croches, shuffle, en arrière, en avant, boom bap ; **dosage** de 0 à 130 %.
  - **« Tirer le groove de ce clip »** mémorise la mise en place et les accents d'un jeu (notes, batterie ou son enregistré) pour les donner à d'autres clips (« Mes grooves »).
  - **« Appliquer pour de bon »** déplace vraiment les notes.
- **Capturer** (bouton ⊕ ou Maj+R) : ce que vous venez de jouer au clavier devient un clip, même sans avoir enregistré. Joué pendant la lecture, chaque note garde sa place ; joué à l'arrêt, la phrase part de la tête de lecture. Si la place est prise, une piste au même son est créée juste en dessous.
- **Outils MIDI** (menu « ✦ Outils MIDI » du piano roll, sur les notes choisies ou tout le clip) :
  - **strum** : les accords s'égrènent vers le haut ou le bas ;
  - **rythme euclidien** : un accord tenu rejoué sur 3 coups sur 8, 5 sur 8… (clave, tresillo) ;
  - **variation** : quelques notes changent dans la gamme, la première de chaque mesure reste ;
  - **hasard** : hauteur (dans la gamme), force et placement, chacun dosé.
- **Accord mémorisé** : tenez un accord et touchez « Mémoriser » ; chaque touche le joue ensuite, transposé.
- **Pas à pas** : le piano roll a une vue séquenceur, une case par double-croche et des lignes dans la gamme (au clic, au doigt, au clavier).
- **Plusieurs instruments depuis un clavier** : le bouton ● d'une piste l'arme ; toutes les pistes armées jouent ensemble. La fenêtre « Entrée MIDI » (menu ⋯ de la piste) règle le canal et la zone de touches (basse à gauche, piano à droite).
- **MPE** (Seaboard, Linnstrument, Osmose…) : chaque doigt plie, appuie et glisse sur sa propre note ; l'expression est enregistrée avec la note et rejouée.
- **Assigner MIDI** fonctionne maintenant pour n'importe quel réglage : mixeur, effets de toutes les tranches (fenêtre des effets), réglages des instruments.

## Version 0.27.0 (03/12/2026)

**Voix et audio fin** (éditeur d'un clip audio, nouveaux onglets « Son, Warp, Enveloppe, Notes de la voix ») :
- **Notes de la voix** : « Trouver les notes » repère chaque note chantée (ou jouée par un instrument qui joue une note à la fois).
  - On monte ou baisse une note en la glissant (par demi-ton, Alt pour un réglage libre) ou avec les flèches.
  - Pour chaque note : **hauteur**, **vibrato** (0 % = note droite, 200 % = vibrato renforcé) et **durée** (sans changer la hauteur).
  - **« Recaler la justesse »** met chaque note sur le demi-ton le plus proche en gardant le vibrato ; **« Revenir au son enregistré »** oublie tout. Le son d'origine est toujours gardé.
- **Warp** : des repères calent un moment du son sur la grille. Les attaques du son sont marquées en jaune.
  - **« Caler les attaques »** pose un repère sur chaque attaque et le recale sur la double-croche la plus proche (une batterie jouée un peu en avance ou en retard tombe juste).
  - Repères à glisser, aux flèches, à enlever avec Suppr ; double clic pour en poser un.
  - **Algorithme d'étirement** par clip : rythmique (batterie), tonal (voix, instrument seul) ou complet (morceau entier).
- **Enveloppe de clip** : une courbe de volume propre au clip, qui le suit quand on le déplace (clic pour poser un point, glisser, clavier).
- **Consolider** (éditeur et menu d'un clip) : les clips choisis d'une piste deviennent un seul son ; un clip d'instrument devient un clip audio sur une nouvelle piste juste en dessous.
- **Effets de voix** (menu « Voix » des effets) :
  - **vocodeur** : la voix fait parler un accord de synthé (note, accord, souffle, réactivité, brillance) ;
  - **transformateur de voix** : hauteur (±12 demi-tons et fine), timbre plus sombre ou plus clair, robot ;
  - **dé-esseur** : baisse les « s » et les « ch » trop forts, avec une écoute des seuls aigus pour bien régler la fréquence.

## Version 0.26.0 (03/12/2026)

**Accompagnement intelligent** (bouton « 🎸 Accompagnement ») :
- **Piste d'accords** : la grille du morceau, affichée sous la règle de l'arrangement.
  - On l'écrit d'un trait (« C G Am F », ou en solfège « Do Sol Lam Fa ») ou mesure par mesure, avec jusqu'à quatre accords par mesure, des septièmes, des sus, des renversements (« C/E ») ; « % » reprend l'accord précédent.
  - **« Reconnaître depuis mes pistes »** retrouve les accords joués par les pistes d'instrument.
  - Dans l'analyse d'un enregistrement (piano ou guitare), **« Vers la piste d'accords »** y pose les accords entendus.
  - Dans l'arrangement : clic sur un accord pour le modifier, clic droit pour l'enlever.
- **Musiciens virtuels** qui jouent la grille, chacun sur sa piste :
  - **batteur** : pop, rock, funk, hip-hop, house, ballade ; roulements en fin de phrase et crash au départ ;
  - **bassiste** : fondamentales, croches, octaves, groove, walking jazz ; approche chromatique de l'accord suivant ;
  - **pianiste** : accords tenus, pop rythmé, comping jazz, arpèges, ballade ; les accords s'enchaînent par le chemin le plus court.
  - **Intensité** et **complexité** se règlent pour chacun. **« Rejouer »** applique les nouveaux réglages, **« Autre version »** joue autrement dans le même style.
  - Les parties sont des clips ordinaires d'une phrase (4 mesures de batterie, 8 de notes), modifiables dans le séquenceur ou le piano roll.
- **Icône du bureau** : sur Mac, plaque arrondie au gabarit Apple (avec sa marge et son ombre) au lieu d'un carré plein ; même plaque arrondie sur Windows et Linux.

## Version 0.25.0 (03/12/2026)

**Synthés nouvelle génération, boucles et navigateur de sons** :
- **Cinq nouveaux instruments**, avec 23 sons d'usine (le navigateur passe à 80 sons) :
  - **Wavetable** : six tables (de base, synchro, PWM, repli, voix, numérique), une position qui fait passer d'une forme à l'autre et un balayage pendant la note ; unisson jusqu'à 7 voix étalées en stéréo ; la forme jouée est dessinée ;
  - **Granulaire** : un nuage de grains pris dans une source (nuage, voix, verre, souffle) ou dans **son propre son** ; position, taille, densité, dispersion et désaccord des grains ;
  - **Modélisation physique** : six matières (bois, métal, verre, cloche, peau, corde), résonance, dureté du maillet et bruit de frappe : marimba, cloches, tambours, cordes pincées ;
  - **Orgue à tirettes** : neuf tirettes (on tire vers le bas pour monter, comme sur un vrai orgue), percussion, clic de touche, cabine tournante lente ou rapide ;
  - **Piano électrique à lames** : grognement quand on joue fort, cloche à l'attaque, tremolo.
- **Modulateurs** : ils visent maintenant aussi la **coupure** et la **hauteur** de l'instrument (wobble, vibrato).
- **Bibliothèque de boucles** (bouton « ➰ Boucles ») : 27 boucles de batterie, percussions, basse, accords, nappes et mélodies ; recherche par sorte, genre et ambiance ; préécoute au tempo du morceau ; « Ajouter » crée une piste à la mesure de la tête de lecture, **dans la tonalité du morceau**. Les boucles sont des clips de notes, modifiables comme les autres.
- **Navigateur de sons** : **tags de caractère** (chaud, brillant, sombre, doux, percussif, nappe…) à combiner, recherche par tag, et bouton **≈** qui liste les sons **les plus proches** d'un son, avec un score de ressemblance.

## Version 0.24.0 (03/12/2026)

**Racks, batterie, sampler et modulateurs** :
- **Racks** (dans la liste des effets, groupe « Racks ») :
  - le son passe dans **jusqu'à six chaînes en parallèle**, chacune avec ses effets, son volume, son panoramique et un bouton pour la couper ;
  - **huit macros** : chacune pilote un ou plusieurs réglages des effets des chaînes, entre deux bornes ; les macros s'automatisent comme les autres réglages ;
  - **racks tout prêts** (compression parallèle, élargisseur stéréo, graves et aigus séparés, espace) et **« Mes racks »** pour garder les siens.
- **Pads de batterie** (Pads, roue crantée d'un pad) :
  - **groupes d'étouffement** : les pads d'un même groupe se coupent entre eux (charleston ouverte et fermée) ;
  - **chaîne d'effets propre à chaque pad** ;
  - **source instrument** : un pad peut jouer une note d'un instrument au lieu du son du kit ;
  - attaque et chute réglables ; début, fin et lecture à l'envers pour les sons enregistrés.
- **Sampler complet** (instrument « Sampler ») :
  - forme d'onde : glisser dessus place le début et la fin ;
  - modes **classique**, **coup unique** et **tranches** (une tranche par touche) ; découpage en 4, 8 ou 16 parts égales ou **aux attaques** ;
  - lecture à l'envers, boucle tant que la note est tenue, **suivre le tempo** (le son s'étire sans changer de hauteur).
- **Modulateurs** (en bas de la fenêtre des effets d'une piste) : **LFO** (cinq formes, calé sur le tempo ou libre) et **enveloppes** (qui repartent à chaque note), branchés sur le volume, le panoramique, le filtre, tout réglage automatisable d'un effet ou une macro de rack ; ils jouent en lecture, en Live et à l'export.

## Version 0.23.0 (03/12/2026)

**Vue Session et Live Loops** (onglet Live) :
- **Grille de clips à part de l'arrangement** :
  - une colonne par piste, une ligne par scène ; à la première ouverture, la grille reprend les clips de l'arrangement (en copie) ;
  - ＋ crée un clip dans une case vide ; les prises à la volée y vont aussi ;
  - glisser une case vers une autre la déplace (Ctrl ou Alt : la copie) ; vers l'arrangement, elle y est copiée sur la mesure visée ;
  - un clip de l'arrangement glissé sur une case, ou « Copier dans la vue Session » dans son menu, y est copié.
- **Modes de lancement** (bouton ⋯ d'une case) : déclencher, tenir (joue tant qu'on appuie), bascule, répéter (repart à chaque temps tant qu'on tient) ; **legato** (reprend là où en était le clip remplacé).
- **Enchaînements automatiques** : après la longueur du clip ou 1 à 16 mesures, clip suivant, précédent, premier, dernier, au hasard, un autre, rejouer ou arrêter ; une seconde action avec une probabilité.
- **Scènes** : nom, **tempo et signature** appliqués au lancement ; ajouter, insérer, dupliquer, supprimer.
- **Enregistrer dans l'arrangement** : armé, tout ce qui est joué dans la grille est écrit dans l'arrangement à l'arrêt, à partir de la tête de lecture, tempos des scènes compris.

## Version 0.22.0 (03/12/2026)

**Effets de studio**, dans le menu « Couleurs et espaces » de la fenêtre Effets :
- **Saturation et amplis** :
  - sept modèles : bande, lampe, pédales overdrive et fuzz, amplis clair, crunch et lead ;
  - égaliseur d'ampli (graves, médiums, aigus) et baffle ;
  - le volume reste le même quand on monte le gain.
- **Réverbération à convolution** :
  - sept espaces intégrés : pièce, studio, salle de concert, plaque, chambre d'écho, cathédrale, ressort ;
  - ou une réponse impulsionnelle chargée depuis un fichier ;
  - réglages : durée, pré-délai, coupe-bas et coupe-haut.
- **Écho à bande** (pleurage, usure de la bande) et **écho ping-pong**.
- **Chorus d'ensemble** à trois voix et **flanger**.

**Général** :
- **Chaîne d'effets du général** : des effets qui traitent tout le morceau.
- **Assistant de mastering** :
  - il écoute le morceau et propose un égaliseur, un compresseur de bus et un limiteur ;
  - il vise un volume perçu au choix : streaming −14, CD −11, club −9 ou podcast −16 LUFS ;
  - les crêtes restent sous −1 dBFS ;
  - on applique la proposition en un clic, et Ctrl+Z revient en arrière.

**Latence compensée sur tout le mixage**, envois et général compris. La latence compensée s'affiche sur la tranche du général.

**Correction** : les répétitions des échos ne dérivent plus (elles prenaient 3 ms de retard à chaque tour).

## Version 0.21.0 (02/12/2026)

**Mixage de pro** :
- **Égaliseur 8 bandes** : coupe-bas et coupe-haut (12 ou 48 dB/oct), plateaux, cloches, encoche. On règle les bandes à la souris ou au doigt sur la courbe : glisser une poignée change la fréquence et le gain, la molette change la largeur, un double-clic allume ou éteint la bande. Au clavier : 1 à 8, les flèches, Page ↑/↓ et Entrée. Pendant la lecture, le spectre du son s'affiche derrière la courbe.
- **Effets de studio**, dans le menu « Studio » de la fenêtre Effets :
  - compresseur de bus « glue », avec dosage parallèle ;
  - compresseur multibande à trois bandes ;
  - porte de bruit ;
  - limiteur à anticipation, à placer où l'on veut (sa latence est compensée sur tout le mixage) ;
  - utilitaire : gain, largeur, mono, phase de chaque canal, balance.

  La réduction de gain de ces effets s'affiche pendant la lecture.
- **Groupes de pistes** :
  - Ctrl+G, ou le menu ⋯ d'une piste, la range dans un groupe ;
  - un groupe peut se replier et s'imbriquer dans un autre ;
  - chaque groupe a sa propre tranche : volume, muet, solo de toutes ses pistes, effets.
- **Couleurs au choix** : un nuancier de 12 couleurs dans le menu ⋯, pour une piste ou pour un groupe et toutes ses pistes.
- **Vumètres** : une barre RMS sous la crête, et le volume perçu en LUFS sur le général (momentané, court terme, intégré, crête) avec un repère de cible.

## Version 0.20.0 (30/11/2026)

**Du son à la séquence** : charger une chanson, la séparer en six pistes (voix, batterie, basse, guitare, piano, autres) et en tirer des parties jouables (chant, basse, piano, guitare, batterie) calées sur son tempo, avec les nuances et le volume de la vraie piste. Une partie guitare ou piano qui a sa propre piste séparée s'ajoute avec cette vraie piste, plus juste, et la partie rejouée en sourdine. Nouveaux instruments enregistrés : piano Salamander (piano des parties trouvées) et guitare acoustique FSBS. Tout se calcule dans l'appareil.

## Version 0.19.5 (28/11/2026)

Fiabilité, sans changement de fonctionnement : projets enregistrés avec un numéro de format et relus de façon robuste (migration par étapes) ; 94 tests unitaires en plus de la QA ; code réorganisé en fichiers plus petits ; textes rangés en un fichier par langue ; sur téléphone et tablette, affichage plafonné à 2× et moteur mis en veille quand l'onglet est caché ; vérifications automatiques à chaque envoi sur GitHub.

## Version 0.19.3 (25/11/2026)

Rassemble tout ce qui a été fait depuis la 0.19.1 : chaînes d'effets à la place de la tranche fixe (ajouter, retirer, réordonner les étages, automation, préréglages) ; mesures en 6/8, 9/8, 12/8, 5/8 et 7/8 ; clips enregistrés à la volée en mode Live (avec pitch bend, molette, arpégiateur) ; interface retravaillée (icônes dessinées, fenêtres maison, niveau de chaque piste, zoom à la molette et au pincement, menu sur un clip, accueil par modèle, prise visible en rouge, export annulable) ; ajout de pistes dans la barre d'arrangement ; signature reprise à l'import MIDI ; moteur natif activé par défaut sur Mac ; la règle s'allonge pendant un enregistrement au-delà de 48 mesures.

## Jeu expressif et production (v0.19)

- **Pitch bend, molette de modulation et aftertouch** du clavier MIDI (le DGX-670 envoie les deux premiers) : joués en direct sur la piste choisie, enregistrés dans le clip, gardés dans le projet, rendus à l'export audio et écrits dans l'export MIDI (relus à l'import). Plage du bend réglable (± 2 demi-tons par défaut, jusqu'à ± 12) dans les réglages de l'instrument. La molette ajoute du vibrato ; l'aftertouch gonfle le son et ajoute un léger vibrato.
  - **Molettes à l'écran**, à gauche du clavier à l'écran : pitch bend (revient au centre au relâchement) et modulation (reste où on la laisse), à la souris, au doigt ou au clavier (flèches).
  - **Ligne des contrôles** sous le piano roll (bouton « 〰 Contrôles ») : voir, dessiner à la souris ou au doigt, effacer le bend, la modulation ou la pression d'un clip.
  - Une molette déjà assignée à un réglage du mixeur garde son assignation.
- **Exporter une partie seulement** et **WAV 24 bits / 48 kHz** : menu ▾ à côté d'Exporter, « Options d'export… ». Tout le morceau, la zone de boucle, ou de la mesure X à la mesure Y ; avec ou sans la fin du son (2,5 s de réverb et de relâchement). WAV en 16 bits (CD, streaming) ou 24 bits (studio, mastering), à 44,1 ou 48 kHz. Le MP3 et les pistes séparées suivent la même partie et la même fréquence ; le nom du fichier indique les mesures (« _m2-3 »). Le passage exporté sonne exactement comme dans le morceau (les notes tenues depuis avant y sont). Le MIDI exporte toujours tout.
- **Comping** : un clip enregistré en boucle (plusieurs prises) montre une ligne par prise dans l'éditeur. Glisser sur une prise la garde sur ce passage, à la souris ou au doigt ; au clavier, flèches puis Entrée. Les jonctions entre prises ont un fondu très court, sans clic. Le bouton « Prise N » reprend une prise sur tout le clip.
- **Fondus enchaînés** entre deux clips audio qui se touchent : réglage « Fondu enchaîné » du clip de droite. Le clip de gauche continue en s'effaçant pendant que celui de droite monte (à puissance constante, sans creux de volume) ; un X le montre dans l'arrangement. Cela vaut aussi pour les clips qui suivent le tempo.
- **Vrai sidechain** : dans le mixeur, sous le réglage « Sidechain », la source peut être le kick du séquenceur (comme avant) ou n'importe quelle autre piste — un kick importé en audio, une voix qui fait baisser la musique. La source est prise avant son volume : même coupée, elle fait pomper (« kick fantôme »).
- **Envois libres** : « ＋ Envoi » sur une piste du mixeur ; autant d'envois que voulu, chacun vers le bus choisi (un bus est créé s'il n'y en a pas), avec son niveau, pris avant (Pré) ou après (Post) le volume de la piste.
- **Quantification fine** : menu ▾ à côté de 🧲 dans le piano roll. Force (100 % sur la grille, 50 % à mi-chemin), swing appliqué aux notes (66 % ≈ ternaire), humanisation (petits décalages et forces au hasard), légato (chaque note jusqu'à la suivante). Sur les notes sélectionnées, ou toutes.
- **Instruments du Mac** (version bureau macOS) : dans les réglages d'une piste d'instrument, la liste « Instrument du Mac » propose les instruments Audio Unit installés (DLSMusicDevice, AUSampler d'Apple, et Serum, Arturia, Kontakt… s'ils sont installés). La piste joue alors ce plugin : clavier MIDI, clavier à l'écran, enregistrement, piano roll, pitch bend, molette, aftertouch et pédale lui sont transmis, à l'échantillon près. « Fenêtre de l'instrument » ouvre son interface ; ce qu'on y règle est gardé dans le projet (état complet du plugin) et rechargé à l'export. Sur le web, une telle piste reste muette et le dit. Essai réel : `node qa/au-instrument.cjs`.

## Barre du haut repensée (v0.18)

La barre du haut tient sur une ligne et se lit en trois groupes :

- **Projet**, à gauche : nom du morceau, menu **Projet ▾** (nouveau, bibliothèque, versions, ouvrir, enregistrer, importer), annuler et rétablir.
- **Jouer**, au centre : stop, lecture, enregistrement, compteur (mesure, temps, tempo), Tap, mesure (4/4), métronome ♪, boucle (le bouton affiche sa plage, par exemple « ⟲ 1 → 4 »), menu **Prise ▾** (décompte, punch, plage de la boucle).
- **Sortie**, à droite : **Exporter** (WAV) avec son menu ▾ (MP3, pistes séparées, MIDI), réglages ⚙ (clavier MIDI, carte son, langue) et aide.

Une **barre d'arrangement**, juste au-dessus des pistes, réunit l'ajout de pistes (＋ Batterie, ＋ Instrument, ＋ Audio, au début de la barre depuis le 22/11/2026, comme sur la maquette de la V18), la grille, le zoom, les changements de tempo, les repères et les notes du projet.

Sur **téléphone**, la barre tient sur deux lignes sans déborder : ☰, transport et compteur en haut ; projet, métronome, boucle et prise en dessous. Export, réglages et aide sont dans ☰, et le menu Projet propose « Renommer le projet… ». Un appui long sur un clip ouvre son menu même quand le téléphone est occupé (chargement des sons, gros redessin) : c'est la durée de l'appui qui compte ; le menu reste ouvert quand le doigt se lève, même juste après un appui bref (depuis le 21/11/2026).

**Têtes de piste** : le nom de chaque piste s'affiche en entier. M, S, A et le volume restent visibles ; monter, descendre, dupliquer, geler et supprimer sont dans le menu **⋯** de la piste (aussi au doigt sur téléphone, où ces actions n'étaient pas accessibles). Une piste gelée montre ❄ à côté de son nom. Le menu ⋯ reste ouvert pendant la lecture ou une prise (depuis le 21/11/2026) : il se referme par un clic ailleurs, Échap ou un choix.

**Du son à la séquence (V20)** — menu Projet › « Du son à la séquence… » : charge un fichier audio (une chanson, une maquette ; usage personnel) et KHMP en tire de quoi refaire le morceau. **Séparer les pistes** : voix, batterie, basse, guitare, piano et autres instruments (modèle Demucs à six pistes, 177 Mo téléchargés une fois ; mode rapide à quatre pistes sans modèle). **Tempo et tonalité** : tempo, premier temps, changements de tempo en grands passages réguliers. **Chant → notes**, **Basse → notes**, **Piano → notes**, **Guitare → notes** (modèle Basic Pitch) et **Batterie → motif** : chaque partie trouvée s'ajoute au morceau comme une piste jouable et modifiable, calée sur le tempo du son ; quand la vraie piste séparée existe, la partie en reprend les nuances (force de chaque note) et le volume, et la guitare joue six notes au plus en même temps. Les pistes séparées ajoutées au morceau commencent à leur premier temps, pour tomber juste avec les parties rejouées. Une partie guitare ou piano lue sur sa propre piste séparée s'ajoute avec cette vraie piste, et la partie rejouée en sourdine (un seul Ctrl+Z retire les deux). **Instruments** : familles d'instruments reconnues. Tout se calcule dans l'appareil, rien n'est envoyé ailleurs. Limites : le résultat est une base de travail, pas une copie exacte ; compter plusieurs minutes de calcul par minute de son pour la séparation. Détail : `docs/v20-du-son-a-la-sequence.md`.

**Correctifs de l'audit de novembre 2026** (détail : `docs/correctifs-audit-2026-11.md`) : séquenceur au clavier avec les flèches, une prise sur plusieurs mesures donne un seul clip, tempo au centième (93,5), bandeau quand la sauvegarde devient impossible (appareil plein) avec « Enregistrer en fichier », lettres du clavier prises de la vraie disposition, accordeur plus stable sur une machine chargée, export des gros projets environ deux fois plus rapide (pistes rendues par groupes sur plusieurs cœurs).

**Téléphone** : Rétablir est sur la deuxième ligne ; le morceau s'ouvre avec quatre mesures visibles ; le séquenceur montre 8 pas à la fois en grandes cases, un glissé du doigt passe aux 8 suivants ; tout ce qu'on touche fait au moins 44 px.

Les menus s'ouvrent d'un clic ou d'un toucher et se referment d'un clic ailleurs ou avec Échap (le focus revient au bouton). Les raccourcis clavier ne changent pas.

## Piano électrique, basse et percussions (v0.17.1)

Trois ajouts viennent compléter le piano acoustique et la batterie Studio :

- **Piano électrique expressif · Wurlitzer EP200**, famille Claviers et orgues : 47 échantillons mono, jusqu’à quatre nuances réelles. Les zones de notes et les corrections de justesse du mappage original sont respectées ; les nuances n’ont pas toutes les mêmes notes sources. Certaines notes aiguës réutilisent la même prise entre nuances, comme dans la banque d’origine. Plage d’origine MIDI 33–96 ; au-delà, la note source la plus proche est transposée.
- **Basse électrique expressive · Fashionbass**, famille Basses : 190 échantillons mono, cinq nuances et deux prises alternées par note enregistrée. Notes pincées uniquement, sans bruits de corde ni effets du moteur SFZ original. Zones d’origine MIDI 12–72, notes sources 18–69 ; les registres extrêmes hors plage restent obtenus par transposition.
- **Percussions acoustiques · VCSL**, dans le menu Kit d’une piste Batterie : 16 pads nommés, 72 frappes, une à quatre nuances et jusqu’à deux prises selon le son. Tumba, congas ouvertes/étouffées, quinto, bongos ouverts/étouffés, darbuka, claves, shaker, tambourin, guiro et triangle. Les percussions ne déclenchent pas artificiellement le sidechain du kick et ne se coupent pas entre elles comme un charleston.

Ces choix s’utilisent avec le clavier MIDI, la pédale existante, le piano roll et les pads. Les samples personnels restent prioritaires. Les anciens sons ne sont pas remplacés ; aucun nouveau champ n’est nécessaire dans les projets `.khm`. Les corrections de hauteur, les nuances et les prises alternées sont communes au direct et à l’export.

Sources : [Greg Sullivan’s E-Pianos](https://github.com/sfzinstruments/GregSullivan.E-Pianos), Greg Sullivan, CC BY 3.0 ; [Fashionbass](https://github.com/sfzinstruments/karoryfer.fashionbass), Karoryfer Samples, CC0 ; [VCSL](https://github.com/sgossner/VCSL), Versilian Studios, CC0. Les licences, mappages originaux et attributions sont fournis avec les sons. Les prises de percussions trop faibles sont amplifiées avant compression, puis le gain de lecture est calculé à partir du fichier final.

Les ajouts occupent **26,7 Mo** compressés ; mémoire décodée approximative à 48 kHz : Wurlitzer 19 Mio, basse 209 Mio, percussions 17 Mio. Chargement à la demande, uniquement pour les banques utilisées. Le catalogue contient désormais 56 sons d’instrument (dont 32 échantillonnés), et six kits. L’ensemble des cinq banques expressives représente 544 échantillons et 60,7 Mo compressés.

Le même script `python3 tools/build-expressive-banks.py` reconstruit les cinq banques ; il conserve les fichiers déjà vérifiés, sauf avec `--force`. `python3 tools/check-expressive-banks.py` contrôle les 544 fichiers et leurs mappages. `node qa/expressive-demo.cjs --ensemble` génère un projet et quatre écoutes dans `livrables/v0.17.1/`.

L’écoute humaine et les essais avec le Yamaha/Focusrite restent à faire. Les variantes et articulations des moteurs SFZ complets ne sont pas toutes reprises ; le logiciel utilise les enregistrements sélectionnés dans son propre lecteur.

## Banques expressives (v0.17.0)

Deux nouveaux choix complètent les instruments existants, sans remplacer les sons des anciens projets :

- **Piano à queue expressif · Salamander** : dans une piste Instrument, ouvrir **Son** ou **Parcourir les sons** et chercher « Salamander ». Quatre nuances réellement enregistrées (120 échantillons stéréo, 30 notes sources entre MIDI 21 et 108) sont choisies selon la force du jeu. Les notes intermédiaires sont transposées. Le réglage de nuances synthétiques est masqué pour ce piano : son timbre vient des prises originales.
- **Acoustique expressive · Studio** : sur une piste Batterie, choisir ce kit dans **Kit**, puis jouer les **Pads** ou le séquenceur. 16 pads, 115 frappes enregistrées, une à quatre nuances selon l’élément. Grosse caisse, charlestons, cymbales et percussions disposent jusqu’à trois variantes alternées. La caisse claire et les toms ont plusieurs nuances mais pas de variantes à force identique. Un charleston fermé coupe le charleston ouvert de la même piste.
- Les sons personnels importés sur un pad restent prioritaires et sont inclus dans le fichier `.khm`. Les banques embarquées sont référencées par leur identifiant ; elles ne sont pas dupliquées dans chaque fichier projet.
- **Pédale MIDI CC64** : maintien tout-ou-rien, relâchement et réattaque ; les durées enregistrées sont prolongées jusqu’au lever de pédale et sont donc conservées dans l’export audio et MIDI. Arrêt, perte de focus et déconnexion libèrent le maintien. Pas de demi-pédale ni de modélisation des résonances sympathiques.
- **Frappes MIDI enregistrées** : leur force est conservée dans le motif de batterie et à l’export MIDI.
- Une banque incomplète n’est jamais considérée comme chargée. Un export audio est annulé avec un message si un instrument ne peut pas être chargé, pour éviter un fichier incomplet. L’export MP3 contrôle également les crêtes après décodage et réduit légèrement le gain si nécessaire, sans modifier le WAV ni le projet.

Les deux banques ajoutent environ **34 Mo** compressés, chargés à la demande avec six téléchargements/décodages simultanés au plus par banque. La version bureau inclut tous les fichiers. Sur le web, utiliser une première fois chaque banque en ligne pour que le service hors ligne puisse la garder ; un premier chargement hors ligne n’est pas possible. Le cache du navigateur reste soumis à son quota. Une fois décodés à 48 kHz, les sons occupent environ 433 Mio pour le piano et 60 Mio pour la batterie, en plus du reste de l’application : ces banques visent d’abord un ordinateur.

Sources : [Salamander Grand Piano v3](https://github.com/sfzinstruments/SalamanderGrandPiano), Alexander Holm, CC BY 3.0 ; [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums), Versilian Studios et Karoryfer, CC0. Attributions et adaptations dans `public/banks/CREDITS.txt`, licences originales dans les dossiers des banques. Les révisions sources, chemins et empreintes de chaque fichier figurent dans `public/banks/expressive-provenance.json`.

Reconstruction (Python 3, curl et ffmpeg) : `python3 tools/build-expressive-banks.py`. Vérification hors ligne des 235 fichiers : `python3 tools/check-expressive-banks.py`. La reconstruction sélectionne une version allégée : piano limité à 12 secondes par note, batterie à 6 secondes, fondu final de 150 ms. Bruits de mécanique/pédale et résonances du piano source non intégrés ; aucune banque complète de plugin tiers n’est nécessaire.

Exemples : serveur lancé, `node qa/expressive-demo.cjs` produit un projet `.khm`, trois écoutes WAV et deux captures dans `livrables/v0.17.0/` (profil temporaire, aucun projet personnel modifié).

Vérifications musicales finales : à écouter par le propriétaire avec son Yamaha DGX-670, sa pédale et sa Focusrite. Les tests MIDI et micro automatisés utilisent des messages et entrées simulés ; ils ne valident pas le branchement ni la latence de ce matériel réel.

## Fonctions (v0.17)

- **Arrangement** multipiste : clips déplaçables, redimensionnables, duplication, scission, boucle, grille magnétique, zoom ; pistes duplicables et réordonnables. Pendant un enregistrement long, la règle et ses numéros de mesure s'allongent au fur et à mesure (ils s'arrêtaient à la 48e mesure).
- **Automation** : courbes de volume, de pan et de filtre par piste, dessinées dans l'arrangement (bouton **A**) ; depuis la v0.17, aussi n'importe quel réglage des effets de la piste, plugins du Mac compris. Depuis la suite du 21/11/2026 : l'égaliseur (graves, médiums, aigus) et le seuil du compresseur de la tranche, et, pour un instrument de l'application, le filtre et la résonance (lus au départ de chaque note). Depuis le 22/11/2026 : la fréquence du médium et le taux du compresseur.
- **Batterie** : 16 sons, 3 kits, séquenceur à pas avec swing et notes douces, **16 pads** jouables (souris, clavier, MIDI) acceptant vos propres samples.
- **Instruments** : 24 sons (claviers, basses dont 808 et acid, leads, cuivres, flûte, nappes, cordes pincées, cloches) sur quatre moteurs (soustractif, FM, corde pincée, **sampler**).
- **Piano roll** : vélocité par note, transposition, **gamme** (surlignage et aimantation), **accords à un doigt**.
- **Jeu en direct** : clavier d'ordinateur avec notes tenues et changement d'octave, **clavier maître ou pads MIDI**.
- **Enregistrement** : micro calé à l'échantillon près sur le transport, enregistrement de ce que vous jouez (notes, accords et pads) en boucle, décompte.
- **Entrée audio** : choix du micro ou de la carte son, vumètre et gain d'entrée, écoute de contrôle.
- **Clips audio** : gain, fondus d'entrée et de sortie, inversion, normalisation, **étirement au tempo** sans changer la hauteur et **transposition** sans changer la durée.
- **Chaîne d'effets** par tranche : écho, réverb, phaser, auto-pan, bande d'égaliseur, gain, à ajouter, ordonner et couper librement (jusqu'à huit).
- **Chaînes d'effets à la place de la tranche fixe** (21/11/2026) : dans la fenêtre Effets, « Convertir la tranche en effets » (ou « Tout le projet ») transforme le filtre, la saturation, le lo-fi, le chorus, le trémolo, l'égaliseur et le compresseur de la tranche en effets placés en tête de chaîne, avec leurs réglages et leurs courbes : le son ne change pas (vérifié à l'échantillon près). On peut ensuite les retirer, en ajouter, les réordonner (▲ ▼, glisser la poignée ⠿, ou Alt + flèches) et les automatiser, y compris la profondeur du trémolo et la fréquence du médium. Le mixeur et l'assignation MIDI pilotent les effets de la chaîne ; « Revenir à la tranche fixe » reste possible tant que l'ordre du son est gardé. Les anciens projets s'ouvrent en tranche fixe, comme avant.
- **Plugins web** (Web Audio Modules) dans la chaîne d'effets, avec leur propre interface ; un plugin d'exemple est fourni. Un plugin venu d'un autre site demande un accord explicite.
- **Plugins du Mac** (version bureau macOS) : les effets Audio Unit installés sur le Mac s'ajoutent à la chaîne d'effets, avec leurs réglages (fréquences sur une échelle logarithmique, listes de choix, interrupteurs) et leurs préréglages d'usine ; on les entend à l'écoute comme à l'export, et leur latence est compensée.
- **Réglages audio** : choix de la sortie, latence affichée, décalage d'enregistrement réglable ou mesuré. Sur Mac, dans la version bureau : **moteur audio natif** (son par Core Audio, environ 74 ms aller-retour au lieu de 110 sur les haut-parleurs du Mac), **activé par défaut** depuis le 21/11/2026 quand le module natif est présent. Pour le couper : l'interrupteur des Réglages audio (choix retenu) ou `KH_NATIVE=0` au lancement ; s'il ne démarre pas, le son repasse tout seul par le navigateur. Site web, Windows et Linux : inchangés. Avec une carte son externe (Focusrite…), le moteur natif a la carte pour lui seul : plus de craquements dus au navigateur (v0.19.1).
- **Tempo et mesure** : changements de tempo en cours de morceau (posés dans la règle, suivis à la lecture, à l'export et dans le MIDI), signature rythmique de 2/4 à 7/4, et depuis la suite du 21/11/2026 en croches : 6/8, 9/8 et 12/8 (temps d'une noire pointée : métronome, décompte, compteur, lignes de temps), 5/8 et 7/8 (temps d'une croche). La signature part dans le fichier MIDI.
- **Mode Live** : calage du lancement à la mesure, au temps ou immédiat ; scènes lancées aux touches 1 à 9. Depuis la suite du 21/11/2026 : **clips enregistrés à la volée** (ligne « Prise » sous les clips : ● sur une piste d'instrument ou de batterie, la prise part à la mesure suivante, dure 1, 2 (par défaut), 4 ou 8 mesures, puis le clip tourne en boucle ; un second appui abandonne, Annuler la retire ; l'arpégiateur, la répétition de notes, le pitch bend et la molette y sont gardés depuis le 22/11/2026).
- **Mixage avancé** : bus pour regrouper des pistes, bande médium à fréquence réglable avec courbe d'égaliseur visible, compresseur réglable (seuil, taux, réduction affichée), automation des envois de réverb et d'écho et du chorus.
- **Prises multiples** : enregistrement audio en boucle (une prise par tour), choix de la prise, montage par scission ; **punch** sur la zone de boucle ; **correction de justesse** vers la gamme du projet.
- **Banque généraliste** : 29 instruments échantillonnés, classés en huit familles (claviers et orgues, guitares, basses, cordes, cuivres, bois, percussions mélodiques, voix et ambiances), et une batterie acoustique. Seuls les sons utilisés sont chargés, depuis les fichiers embarqués. Les sons de synthèse et le sampler restent disponibles.
- **Grille fine** : triples-croches, triolets de croches et de doubles, placement libre ; quantification ; motifs de batterie en 1/32 ou en triolets ; MIDI fidèle au 1/24 de pas.
- **Édition des clips** : rognage par les deux bords, sélection multiple (Maj+clic) pour déplacer, dupliquer ou supprimer en groupe, boucle tracée dans la règle (Maj+glisser).
- **Réglages par pad** (volume, hauteur, panoramique) ; outils de motif (décaler, doubler).
- **Préréglages de mixage** par piste ; **notes du projet**.
- **Effets de modulation** par piste : chorus, trémolo calé sur le tempo, lo-fi.
- **Accordeur** sur l'entrée audio.
- **Visite guidée** interactive, depuis l'aide.
- **Découpage sur les pads** : un son devient 8 ou 16 tranches (égales ou selon les attaques) jouables et réarrangeables.
- **Effets de performance** en mode Live : écho et réverb à la volée, bégaiement, coupure de piste d'un geste.
- **Assignation MIDI** : boutons et curseurs d'un contrôleur reliés aux réglages du mixeur.
- **Export MP3** (192 kbit/s), copier/coller de clips, analyseur de spectre sur le général.
- **Clavier à l'écran** : jouable au doigt (plusieurs touches, glissé) ou à la souris.
- **Sélection de notes** : rectangle de sélection, déplacement en groupe, copier/coller, flèches du clavier.
- **Répétition de notes** sur les pads (roulements), enregistrable.
- **Finition** : égaliseur et largeur stéréo sur le général, mesure du volume perçu (LUFS), export au niveau des plateformes (−14 LUFS) avec limiteur.
- **Mes projets** : plusieurs projets gardés dans le navigateur, modèles de départ (trap, house, lo-fi).
- **Arpégiateur** : notes tenues égrenées au tempo (quatre modes), jouable et enregistrable.
- **Repères** nommés dans la règle (Intro, Refrain…) pour naviguer.
- **Téléphone et tablette** : mise en page compacte et commandes tactiles.
- **Mode Live** : lanceur de clips et de scènes calé sur la mesure, filtre général, tap tempo.
- **Mixeur** : volume, pan, muet/solo, égaliseur 3 bandes, filtre, saturation, compresseur, **sidechain** sur le kick, réverb (durée réglable), écho (temps et répétitions), limiteur général, vumètres.
- **Projet** : annuler/rétablir, sauvegarde automatique locale, fichiers `.khm` (sons inclus), export WAV.
- **Passerelles** : export des pistes séparées (un WAV par piste, en ZIP), export et import de fichiers MIDI standard, pour continuer dans un autre logiciel.
- **Application installable** : la version construite (`npm run build`) fonctionne hors-ligne après une première visite et s'installe comme une application depuis Chrome ou Edge.

## Nouveaux sons (v0.15)

Sur une piste **Instrument**, ouvrir le menu **Son** dans l’éditeur. Les sons enregistrés sont classés par famille avant les sons de synthèse.

| Famille | Ajouts |
|---|---|
| Claviers et orgues | Piano droit honky-tonk, piano électrique enregistré, clavinet, orgue à tirettes, orgue d’église |
| Guitares et basses | Guitare acoustique acier, guitare saturée, basse slap |
| Cordes et cuivres | Violon solo, contrebasse à l’archet, trompette, trombone |
| Percussions mélodiques | Marimba et vibraphone enregistrés, steel drum |
| Voix et ambiances | Nappe aérienne, texture cinématique, chœur synthétique |

Les 18 ajouts représentent 450 fichiers MP3 (25 notes par son, MIDI 24 à 96). Ils sont inclus dans la version bureau ; dans la version web, un son doit être chargé une première fois en ligne avant de pouvoir être réutilisé hors ligne. Les instruments et leurs identifiants précédents sont conservés, ainsi que le format `.khm`.

Les sons ont une seule couche de vélocité. Les orgues à tirettes et d’église, les cordes, le violon, le violoncelle, la contrebasse à l’archet, les chœurs et les ambiances proposent désormais des notes longues avec boucle de maintien et raccord fondu. Les sons percussifs gardent leur décroissance naturelle. Le piano droit a une couleur honky-tonk, distincte d’un piano droit neutre. L’écoute humaine et les essais sur matériel réel restent à faire.

## Notes longues et navigateur de sons (v0.15.1)

- **Parcourir les sons**, dans l’éditeur d’une piste Instrument : rechercher par nom (avec ou sans accents), filtrer par famille et retrouver ses **Favoris**. Les favoris restent sur cet appareil et ne modifient pas le projet.
- Le bouton **▶** préécoute un son sans changer l’instrument de la piste ni démarrer le transport. Cliquer sur son nom pour l’appliquer ; ce changement reste annulable. **Échap** ferme le navigateur et arrête la préécoute.
- **Notes longues**, à côté du choix du son pour les instruments compatibles, prolonge la partie tenue jusqu’au relâchement, en direct comme dans l’arrangement et à l’export. L’attaque d’origine est conservée et la fin reste progressive. On peut désactiver ce réglage.
- Les instruments compatibles nouvellement sélectionnés activent ce maintien par défaut. Un ancien projet sans ce réglage conserve sa durée précédente ; le bouton permet de l’activer explicitement. Le choix voyage dans le fichier `.khm`.
- La boucle est calculée à partir d’une portion du son avec raccord de phase et fondu croisé. Le réalisme du maintien et l’équilibre des timbres restent à vérifier à l’oreille sur du matériel réel.

## Nuances et sons plus réguliers (v0.15.2)

- **Nuances**, dans les réglages d’un instrument enregistré : une note jouée doucement (clavier MIDI sensible au toucher, ou force réduite dans le piano roll) sonne plus feutrée et attaque un peu moins sec ; jouée fort, le son s’ouvre complètement. À zéro, la force ne change que le volume. Les nouveaux instruments enregistrés ont des nuances par défaut ; un ancien projet garde exactement son son.
- Les sources libres utilisées n’ont qu’une prise par note : les nuances sont obtenues en assombrissant le timbre selon la force, relativement à la hauteur de la note. Sur des sons déjà doux (piano électrique, nappes), l’effet est discret.
- **Registres égalisés** : le volume perçu de chaque note enregistrée est ramené vers la tendance de son instrument. Plus de note qui ressort ou disparaît par rapport à ses voisines (écart maximal mesuré : 1,3 dB entre deux notes enregistrées voisines, contre 11 dB avant), tout en gardant un grave plus rond et un aigu plus léger.
- **Raccords des notes longues** : fondu de 100 ms, niveau corrigé pendant le fondu et compensation progressive sur toute la boucle. Plus de bosse ou de creux de niveau à chaque tour (jusqu’à 8 dB avant sur certaines notes), et aucun clic, mesurés sur les 237 boucles.

## Ne rien perdre, gros projets, plugins du Mac (v0.17)

- **Versions du morceau** (menu Projet) : une version est gardée toutes les deux minutes de travail, à l'ouverture et avant chaque restauration ; on revient à n'importe laquelle, et Annuler ramène l'état d'avant.
- **Après un plantage** (onglet ou application fermés net, ordinateur éteint) : au lancement suivant, le morceau est rouvert tel qu'il était à la dernière sauvegarde automatique, avec un message et un accès aux versions. Une sauvegarde illisible est remplacée par la dernière version lisible.
- **Version bureau Mac : vrais fichiers** : Ouvrir, Enregistrer (Cmd+S réécrit le même fichier), Enregistrer sous (Cmd+Maj+S) dans le dossier de son choix, fichiers récents dans le menu Projet, double-clic sur un `.khm` dans le Finder. Écriture sûre : un plantage pendant l'enregistrement ne laisse jamais un fichier à moitié écrit.
- **Gestes plus sûrs** : un glissé (note, poignée, vélocité, boucle, clip, point d'automation, séparation) annulé par le système revient comme avant ; un deuxième doigt ne le perturbe pas ; une souris relâchée hors de la fenêtre ne laisse rien accroché.
- **Clips audio qui suivent le tempo** (bouton « Suit le tempo » d'un clip audio) : le son s'étire sans changer de hauteur pour suivre le tempo du morceau et ses changements, à l'écoute comme à l'export ; tempo d'origine réglable (boucle à 90 BPM dans un morceau à 120). L'étirement garde chaque coup de batterie à l'heure.
- **Geler une piste** (❄ dans l'en-tête) : son rendu (instrument, effets, automation) devient un clip audio sur une piste juste en dessous ; l'originale est coupée et ne calcule plus rien. Dégeler la ramène.
- **Charge** (mixeur) : mesure la puissance de calcul que demande le mixage, avec les notes en retard et les décrochages de la dernière lecture.
- **Fenêtre des plugins du Mac** (version bureau) : bouton « Fenêtre du plugin » dans la chaîne d'effets ; ce qu'on y règle est enregistré dans le projet.

## Tests unitaires et vérifications rapides

La logique sans interface (modèle de projet, temps et tempo, signatures, comping, automation, gammes et accords, MIDI, sauvegarde et migration des projets, chaînes d'effets, annuler / rétablir…) est couverte par des tests unitaires (`tests/unit/`, Vitest) :

```bash
npm run typecheck   # vérification des types
npm test            # tests unitaires (quelques secondes)
npm run build && npm run smoke   # test de fumée de la version construite dans un vrai navigateur
```

Le test de fumée (`qa/smoke-build.cjs`) vérifie que la version construite (avec sa règle de contenu) se charge sans erreur sur ordinateur et téléphone, que les trois onglets s'affichent, et qu'une sauvegarde abîmée n'empêche pas l'application de démarrer.
L'action **CI** lance tout cela à chaque envoi et à chaque pull request.

## QA

Chaque cas d'usage est couvert par un test de bout en bout dans un vrai navigateur (`qa/run.cjs` assemble les parties de `qa/parts/`, plus de 840 cas).
Le plus simple, serveur compris :

```bash
npm run qa:all
```

Ou, avec le serveur de développement déjà lancé sur le port 5173 :

```bash
npm run qa
```

Le rapport est écrit dans `qa/REPORT.md`. Les cas EM comparent des exports à une **empreinte sonore** enregistrée (`qa/empreintes/`) ; après un changement de son voulu et écouté : `KH_EMPREINTE=maj npm run qa:all -- EM`. Pour continuer à modifier le code pendant une campagne : `qa/snapshot.sh <dossier> npm run qa:all` la lance sur une copie figée. Si Chromium est déjà installé sur la machine, `KH_CHROMIUM_PATH=/chemin/vers/chromium npm run qa:all` permet de l’utiliser. Un seul domaine : `npm run qa -- L` (Live), `npm run qa -- AU,F` (automation et clips audio).
Les tests utilisent Playwright (`npm i -D playwright` puis `npx playwright install chromium` si besoin) ; le cas E04 utilise `python3` pour vérifier l'archive ZIP.

## Version bureau

```bash
npm run desktop
```

ouvre l'application dans une fenêtre de bureau (Electron). `npm run desktop:build` produit l'installateur de votre système dans `release/`.
Sur GitHub, l'action **Version bureau** construit les installateurs Windows, macOS (puces Apple et Intel) et Linux ; ils se téléchargent dans les *Artifacts* de l'exécution.
Poser une étiquette de version (`git tag v0.8.0 && git push origin v0.8.0`) les publie dans la page **Releases** du dépôt.
Ils ne sont pas signés : Windows et macOS afficheront un avertissement au premier lancement.

Sur Mac, la version bureau embarque un **module natif** (`native/kh-au-bridge`) pour les plugins Audio Unit et le moteur audio natif. Pour le construire (un fichier pour les puces Apple et Intel) :

```bash
npm run native
```

`KH_ARCHS=arm64 npm run native` le construit pour une seule puce, plus vite. Sans lui, la version bureau marche comme la version web.
Vérifications natives (sur un Mac) : `node qa/au-bridge.cjs 60`, `node qa/native-io.cjs 60`, `node qa/au-window.cjs` (fenêtre des plugins), `node qa/empreinte-mac.cjs` (empreinte sonore des plugins du Mac), `node qa/desktop-files.cjs` (fichiers de projet), et `node qa/packaged-mac.cjs --strict` pour l'application de l'installateur.

## QA automatique

L'action **QA** relance toute la campagne à chaque mise à jour du dépôt et joint le rapport à l'exécution. L'action **CI** (types, tests unitaires, banques, construction, test de fumée) tourne aussi sur chaque pull request ; la mise en ligne ne se fait que si les tests unitaires passent.

## Mise en ligne

Le fichier `.github/workflows/deploy.yml` publie l'application sur GitHub Pages à chaque mise à jour de `main`.
À activer une fois : dans le dépôt, *Settings > Pages > Source : GitHub Actions*.

## Sons embarqués

Les vrais instruments viennent de banques libres, converties par `tools/build-banks.sh` dans `public/banks` :

- instruments : **FluidR3 GM** de Frank Wen, licence CC BY 3.0 (la mention de l'auteur est obligatoire : elle figure dans l'aide de l'application et dans `public/banks/CREDITS.txt`) ;
- batterie acoustique : **Virtuosity Drums** de Versilian Studios, licence CC0.

## Passation

`docs/PASSATION.md` décrit l'architecture, ce qui n'a jamais été vérifié, les limites assumées et le plan du prototype natif (V14b). `CLAUDE.md` rappelle les règles du projet.

## Dépendance

L'export MP3 utilise [`@breezystack/lamejs`](https://www.npmjs.com/package/@breezystack/lamejs) (licence LGPL), chargé seulement au moment d'exporter.
L'hôte de plugins web utilise `@webaudiomodules/sdk` (licence MIT). Le reste de l'application est sans dépendance d'exécution. Electron et electron-builder ne servent qu'à la version bureau.

## Structure

- `src/types.ts` — types du modèle de données ; il réexporte `src/model/` : `project.ts` (pistes, projets, migration, démo, modèles), `presets.ts` (catalogue des sons), `timing.ts` (tempo, signatures, grilles), `automation.ts` (courbes, effets), `comp.ts` (comping), `music.ts` (gammes, accords, kits)
- `src/persist.ts` — relecture sûre des projets enregistrés : numéro de schéma, étapes de migration, sauvegarde abîmée
- `src/i18n.ts` et `src/i18n/` — textes en trois langues (un fichier par langue)
- `src/audio/graph.ts` — graphe de mixage (partagé entre temps réel et export) ; `src/audio/voices.ts` — batterie, pads et instruments ; `src/audio/schedule.ts` — séquenceur, clips au tempo, comping
- `src/audio/engine.ts` — transport, mode Live, enregistrement, rendu hors-ligne, WAV
- `src/audio/wam.ts` — hôte de plugins web ; `public/wam/kh-tape` — plugin d'exemple
- `src/audio/au.ts`, `src/audio/native-io.ts`, `src/ui/native.ts` — plugins du Mac et moteur audio natif ; `native/kh-au-bridge` — module natif ; `electron/native-preload.cjs` — pont isolé vers la page
- `src/audio/banks.ts` — chargement des instruments enregistrés ; `src/audio/expressive/` — manifeste des banques expressives, un fichier par banque (généré)
- `src/audio/tune.ts` — correction de justesse
- `src/audio/stretch.ts` — étirement temporel et transposition des sons
- `src/audio/loudness.ts` — mesure LUFS et limiteur d'export
- `src/ui/library.ts` — fenêtre des projets et des modèles
- `src/input.ts` — jeu en direct (clavier, MIDI, accords, arpégiateur) et écriture des prises
- `src/files.ts` — export et import MIDI, archive ZIP des pistes séparées
- `public/` — manifeste, icône et service worker (hors-ligne)
- `src/store.ts` — état, historique, persistance
- `src/ui/` — arrangement, éditeurs, mixeur, Live, barre supérieure
- `tests/unit/` — tests unitaires (Vitest) ; `qa/` — campagne de bout en bout et test de fumée
