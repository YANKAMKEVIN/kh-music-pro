"""V39 : djembé (frappes enregistrées, CC0) et kora (modèle physique calculé), pour tools/build-expressive-banks.py.

Djembé : trois tambours enregistrés, publiés sous CC0 1.0 sur freesound.org par carlmartin (paquet « Djembe Hits »,
deux djembés : « Djembe » et « Jembay »), Infinita08 (« Djembe Drum Sample Library ») et domingus (« Djembe Samples »).
freesound ne permet de télécharger les fichiers d'origine qu'avec un compte : la banque part des aperçus publics
(MP3 128 kbit/s, adresse cdn.freesound.org), dont l'empreinte SHA256 est figée ci-dessous. La licence de chaque son a été
lue sur freesound le 10/12/2026 (filtre « Creative Commons 0 »).

Kora : aucun enregistrement libre d'une kora jouée note par note n'existe à notre connaissance (VCSL, VSCO, freesound,
Wikimedia Commons). Les notes sont calculées par tools/kora_model.py, sans aucun son d'autrui.
"""
import hashlib
import subprocess
from pathlib import Path

import kora_model

CDN = 'https://cdn.freesound.org/previews/{}/{}_{}-hq.mp3'
USERS = {'carlmartin': 2394766, 'Infinita08': 7818039, 'domingus': 512432}
# (pad, nuance, variante, n° freesound, auteur, titre d'origine, SHA256 de l'aperçu). Nuances : les frappes de chaque pad
# rangées par niveau de crête d'origine, la moitié douce puis la moitié forte (au plus quatre variantes par nuance).
DJEMBE = [
    (0, 0, 0, 158962, 'carlmartin', 'Djembe Hit 5 Center.wav', 'def93c7d3e02fcd1dcd53836171641529122e805e0c7c9d482a912450712b38c'),
    (0, 0, 1, 158966, 'carlmartin', 'Djembe Hit 6 Center.wav', '78c3d2e45765eab4ce2521f448578a7b225e07bff13661fbb0efe68e40e1afa7'),
    (0, 1, 0, 158960, 'carlmartin', 'Djembe Hit 7 Center.wav', '4783171691d540fbc3d0c4daa56a36333d63476b3d405fde94f18ae2dc6814b6'),
    (0, 1, 1, 158959, 'carlmartin', 'Djembe Hit 2 Center.wav', '4bde4b2a940d6ac34cec8065324522b1f6f057385d6f21175bf7f85c1cfeaa05'),
    (1, 0, 0, 158964, 'carlmartin', 'Djembe Hit 5 Rim.wav', 'ff08889575911156e65bfcaf8ebaa7919138cf15288f743fce3c41de9ea95cfe'),
    (2, 0, 0, 158957, 'carlmartin', 'Djembe Hit 13 Hi Rim.wav', 'b0dc8bc760f5e932a23c39777e3d12763e912bcc08456c76ec13cf542c76bfae'),
    (2, 0, 1, 158965, 'carlmartin', 'Djembe Hit 5 Hi Rim.wav', 'b91d7a835a11a5ff325a4b8eb2422c76256267457646b34335d7905a5bb80e1e'),
    (2, 1, 0, 158958, 'carlmartin', 'Djembe Hit 2 Hi Rim.wav', 'ce1b09550e540c774dfc2b98b64bfcf5ce55a335ae708a709c9a857500340f52'),
    (2, 1, 1, 158969, 'carlmartin', 'Djembe Hit 6 Hi Rim.wav', '1314e148d44789f75482bce507fefe36db0f9f11c013fe41a9c1a7ce21914ba5'),
    (3, 0, 0, 158961, 'carlmartin', 'Djembe Hit 7 Center closed .wav', 'c7b09614369421878f5c7168f3bc6cc58b5963c2ac96277a30e822d0e5258eef'),
    (3, 0, 1, 158967, 'carlmartin', 'Djembe Hit 6 Center closed .wav', '17f8e2b3d49ad1603fe8a8f1f93d2a3588427cef4dbdc54a289dbcb05bbf5672'),
    (3, 0, 2, 158963, 'carlmartin', 'Djembe Hit 5 Center closed .wav', '57b2a836531ec1b7394e4065562459a9a1ce8b2d244c38e2fa62f9494f549edc'),
    (4, 0, 0, 158923, 'carlmartin', 'Jembay Hit 1 Center.wav', '2a4b2f2f53c04d9fd695aa9a7698116274262681eb873fc2ac89cb583a5b0f79'),
    (4, 0, 1, 158941, 'carlmartin', 'Jembay Hit 3 Center.wav', 'd4fc8275b85f5ccb374ad600935d248c2a003234f3e80114d58c8ed8633b48d9'),
    (4, 0, 2, 158930, 'carlmartin', 'Jembay Hit 11 Center.wav', 'a0c5d2b254c4490325aaafb3a705beeba0e512bc2c5d3e656b4370b1d078829a'),
    (4, 0, 3, 158952, 'carlmartin', 'Jembay Hit 12 Center.wav', '77f6bf7f9d34cc7a6578bfcacbfb0216acca08cbd8462de3197c418a1b2da5a2'),
    (4, 1, 0, 158945, 'carlmartin', 'Jembay Hit 4 Center.wav', 'f910a174a1621d6623daf8e436e77dd8bd8860f15fd43a7eb1e9cc5dd362d6e0'),
    (4, 1, 1, 158948, 'carlmartin', 'Jembay Hit 8 Center.wav', '643d4444b1cbcb0b9e954657e49c6636b0617d5df88e8813b7619cb83d03b3b1'),
    (4, 1, 2, 158938, 'carlmartin', 'Jembay Hit 9 Center.wav', '5bff196bc7e68d2a8f3417b7b6c20fdd908b36b4b585dc620c08e7790be8757d'),
    (4, 1, 3, 158927, 'carlmartin', 'Jembay Hit 10 Center.wav', 'ffefa57ea81c694bc5b12019d1470cda555222f7dbad58fa6a6e5db4da7001bb'),
    (5, 0, 0, 158937, 'carlmartin', 'Jembay Hit 8 Rim.wav', 'cfaa3cacbea3d18c6ef01e1a4905d8d09d0a4224b97845143e40d433e8cb7781'),
    (5, 0, 1, 158925, 'carlmartin', 'Jembay Hit 10 Rim.wav', 'a1fe9e861c1b4d95ea05ad2336588e86164136834d3390f8efbffc7ba8c16149'),
    (5, 0, 2, 158949, 'carlmartin', 'Jembay Hit 9 Rim.wav', 'c3ebc781e9d4643bec3a911ab5df7dad882a7667410b41a79aae80c9a6275efe'),
    (5, 0, 3, 158933, 'carlmartin', 'Jembay Hit 7 Rim.wav', '0b394a2b7ccb5eb4bd6580168e9146dd428153f070d1e51df02dc64d1ac7506f'),
    (5, 1, 0, 158928, 'carlmartin', 'Jembay Hit 1 Rim.wav', '165007d208f88b63f925884e966eab65b0bf5fdf7be78d1aa38c853f428b4502'),
    (5, 1, 1, 158947, 'carlmartin', 'Jembay Hit 3 Rim.wav', 'd02d3e35f32640c975d471a76b3f30176cf0e07d113c9186085e6bf2eff9c15c'),
    (5, 1, 2, 158956, 'carlmartin', 'Jembay Hit 13 Rim.wav', '6e1040303c0888ad0f10b0e308beb2b80ba2bd4cfb21f60efcd7a1b2e055c7c9'),
    (5, 1, 3, 158935, 'carlmartin', 'Jembay Hit 4 Rim.wav', 'c2acbbca2694aa926a324127d05fe15caa855d5bc9b873422438a82e38dc8eee'),
    (6, 0, 0, 158955, 'carlmartin', 'Jembay Hit 14 Hi Rim.wav', 'b161d59b4abcc0bc379efc193efb8a03d78bf7873b19ef77a179f82caa693aa9'),
    (6, 0, 1, 158932, 'carlmartin', 'Jembay Hit 7 Hi Rim.wav', 'e6ca9621ed1bb34e7fb6045e171d5e64e977101042273e4f9ce52fb0a82125ac'),
    (6, 0, 2, 158926, 'carlmartin', 'Jembay Hit 10 Hi Rim.wav', '00f28ebc7024467bfc9e1cd462d3fcaf7fa62918d4b7a27e129ed2049c65d845'),
    (6, 0, 3, 158939, 'carlmartin', 'Jembay Hit 9 Hi Rim.wav', '208f31114d67bbfbc9dab2a7e94a08bac1e96b36984c89407a2f1503e7a684f9'),
    (6, 1, 0, 158934, 'carlmartin', 'Jembay Hit 4 Hi Rim.wav', '5f650899e6b1f52ea523553494dad14f1c02fbc0bf5801ea0b94e2f536d51c65'),
    (6, 1, 1, 158936, 'carlmartin', 'Jembay Hit 8 Hi Rim.wav', '16521e1b2cd82fbb438657e8636521de5136ba8a6cb952a2ba0e08157db450cf'),
    (6, 1, 2, 158929, 'carlmartin', 'Jembay Hit 11 Hi Rim.wav', '630d469c68c8a14412505688c3a2c5727f6051b059302f5778fe5933f881300d'),
    (6, 1, 3, 158951, 'carlmartin', 'Jembay Hit 12 Hi Rim.wav', '106c314ad0176eefdb8129772deaf7f070f66a0cf59f0e42ad5f2a50c7691758'),
    (7, 0, 0, 158924, 'carlmartin', 'Jembay Hit 1 Center closed .wav', '2a816e66737100541930578e617855dbca3cf59c8e0825f955e43ed130d51c5c'),
    (7, 0, 1, 158940, 'carlmartin', 'Jembay Hit 3 Center closed .wav', '5c8bd8ec82106ae76c54290f7582d33e96afdedfbad2b9a724fc46a3edf2b810'),
    (7, 1, 0, 158954, 'carlmartin', 'Jembay Hit 2 Center closed .wav', 'ce429bde7781f9230fffb50e96d6bf08ff648f6671832cb8e5aeec888331374e'),
    (7, 1, 1, 158944, 'carlmartin', 'Jembay Hit 4 Center closed .wav', '0d2c0b31850b7319bbb5fdee4c7ae82679968ba710114e6d453d38b9b7afb748'),
    (7, 1, 2, 158931, 'carlmartin', 'Jembay Hit 8 Center closed .wav', '4e74c1047504f222eedb64edccef59667be36ccf736c97fa1b0445eb46b0da77'),
    (8, 0, 0, 54020, 'domingus', 'DJEMBE_LO_KING.wav', '3ea08fdce47e9d69e2258c6f9662dc0feb72707bb1509099d7a913d117e0976f'),
    (9, 0, 0, 460970, 'Infinita08', 'djembe_hit10 .wav', '7dc9f9d2f61e51fc90a4bd96873bccc232c06cc1941f98ae8eb10bf9f1b0a75e'),
    (9, 0, 1, 460949, 'Infinita08', 'djembe_hit1.wav', 'fa1efae02fb15148efdd48173b7cded9ff422602adefcac2a77bc2f0c7a81a99'),
    (9, 0, 2, 460968, 'Infinita08', 'djembe_hit12.wav', 'db95d9595be46f70cba7f4a24903cbbb46d799f47587d3b57dd615c1eeef712a'),
    (9, 0, 3, 460962, 'Infinita08', 'djembe_hit5.wav', '5559b6f4ceffec158ac4505d4a1ed65ce3098f1a8e4da7d17f1258d42dd3da97'),
    (9, 1, 0, 460969, 'Infinita08', 'djembe_hit11.wav', '88a1aff20b2239e65e959cb8a9c595748c3b03bbfa0971fdf29f30ec5952669c'),
    (9, 1, 1, 460965, 'Infinita08', 'djembe_hit4.wav', '8c69839b8b83400ff731967ec79632bcdb1ed855c8e7ac3740ac03ede02c2d0f'),
    (9, 1, 2, 460960, 'Infinita08', 'djembe_hit2.wav', '80f649bea73cdc81662ee0aeec6993e5825e6454eb14c3671029e054f3550036'),
    (9, 1, 3, 460964, 'Infinita08', 'djembe_hit3.wav', '9bd662354cd98c238e814bd27fe4c6b4e2842be6bbb969d4ca9ccaa223700fd8'),
    (10, 0, 0, 460954, 'Infinita08', 'djembe_hit7 (rim).wav', '0745ecbf1f23d74cf56e85edf48201ecd75ca98ce449d075028a899348ada2f3'),
    (10, 0, 1, 460980, 'Infinita08', 'djembe_hit9 (rim).wav', '9913b98b89ab94eb8cadd4ec30e4257b997e1cb8e817f6e5d1c19c4fcd0c57ec'),
    (10, 1, 0, 460963, 'Infinita08', 'djembe_hit6 (rim).wav', 'ad367c262c58fba1ad8b9c9c0d400e89b6f87448ef73e50deaf9324c4d5749f2'),
    (10, 1, 1, 460955, 'Infinita08', 'djembe_hit8 (rim).wav', '2f8429d502fcbdc180953d285a1271159fe4656d0d28c3dbd0f99267fc5da52d'),
    (11, 0, 0, 460971, 'Infinita08', 'djembe_hit17.wav', 'c688e0a6a08734db7759486001a3f63272c8e58dedabccde48fccccda3fb14f6'),
    (11, 0, 1, 460961, 'Infinita08', 'djembe_hit20.wav', 'fd199ac32a22b3ca3fe85df86d241772a1cdfb42c2c737895801565517bb1f12'),
    (11, 0, 2, 460959, 'Infinita08', 'djembe_hit22.wav', '8b8fa94cc2bbd9a867fa83bbb536e37d2ec5bfeceb35f0141f7f643fe069a19e'),
    (11, 1, 0, 460976, 'Infinita08', 'djembe_hit18.wav', '30df2ff657b1defabe09aef207eb2cf107f2316e33643a6e1f98e1867bf6b8b2'),
    (11, 1, 1, 460975, 'Infinita08', 'djembe_hit19.wav', '6ed6297a42458ad7a7c5bc6077843d95357be8fa1d1f9ad69a723dd5cbd44bbf'),
    (11, 1, 2, 460958, 'Infinita08', 'djembe_hit21.wav', '32c7e1286253a59d5c2da6dd583d5ca61229689f9e88de82f5e7406e384b9f34'),
    (12, 0, 0, 460983, 'Infinita08', 'djembe_longrim_mute.wav', 'fe741bbb7223ff8b0c7b301775b69fa34a848519245ba3e8ea5740a2f2fe2cdc'),
    (12, 0, 1, 460985, 'Infinita08', 'djembe_longrim_mute3.wav', '0e41ac49b0ba22e6e2bbea397c8fe9c22bb585ca8a3a0613a11cd54f04a9bce2'),
    (12, 0, 2, 460986, 'Infinita08', 'djembe_longrim_mute2.wav', 'faeabe02ebd5aa6e91c8ccd12cab85592c4320a55a1431254a946c55a1a6c183'),
    (13, 0, 0, 460945, 'Infinita08', 'djembe_doublehit8.wav', 'e7c0490fa78c05bec476ef44389dc24a3f3176016891553fe10bdcb21984147d'),
    (13, 0, 1, 460942, 'Infinita08', 'djembe_doublehit3.wav', 'cae60fca88a723518e37faa0f8d3871dcf2fc16e52d75d10c5524400304d670a'),
    (13, 0, 2, 460946, 'Infinita08', 'djembe_doublehit7.wav', 'e60bc30341460e9bfcc898466a1afac713c72557d0f0f7db42e9ccbd868f1a9b'),
    (13, 0, 3, 460943, 'Infinita08', 'djembe_doublehit2.wav', '63107ed3a45bcc381a56cf18ab98fc2fbefd7085537faf146c8cd394c5b0b580'),
    (13, 1, 0, 460947, 'Infinita08', 'djembe_doublehit6.wav', '4d8d0c47ed60361ef8ddaa189e4c69f79fecd03b3ee33ccc041c95c97b9bcdc7'),
    (13, 1, 1, 460948, 'Infinita08', 'djembe_doublehit5.wav', '73f7bd77460436a32b4f8653f02ae638a8136d6fc9dd94e4461704b878b263b7'),
    (13, 1, 2, 460941, 'Infinita08', 'djembe_doublehit4.wav', '82a0babe382c6a058f3f8f9981faf39e31da26e8d31094a41a48792eee6abbd6'),
    (13, 1, 3, 460944, 'Infinita08', 'djembe_doublehit.wav', '6e3970d83b400ab5a449edbb66700ff78ce82a373dc17b508c0e4a95c82667c5'),
    (14, 0, 0, 460951, 'Infinita08', 'djembe_roll5.wav', 'aa64e82841b2e2c17d5039a61ae8a86a1d7fa242b13ac46af8dbf4abdf5e3006'),
    (14, 0, 1, 460966, 'Infinita08', 'djembe_roll6.wav', 'eb47343dde182cef15e3d2cadc1656ca34154a8931c192ac3a38db3d01c80c1c'),
    (14, 0, 2, 460956, 'Infinita08', 'djembe_roll7.wav', '98e45c797e179bb108955a36c6761b94be96ccc856aa1dda9ac8ce0c637f8885'),
    (14, 0, 3, 460977, 'Infinita08', 'djembe_roll2.wav', 'c98f5580c9ff26b8b6a63dbbe19e72353897dd0d21453a35849ac04c0190f4c1'),
    (14, 1, 0, 460953, 'Infinita08', 'djembe_roll4.wav', '5071ebc19107a6bd6cd7a538cd55aae81bf977b4f7a30f1f8a918acedb2177cb'),
    (14, 1, 1, 460957, 'Infinita08', 'djembe_roll8.wav', '4145e98d63b3ea9dcd225749821ac17c3e47e3723090ee177c442fe02fad5b17'),
    (14, 1, 2, 460952, 'Infinita08', 'djembe_roll3.wav', '5514958ec23fcce243806512b2b6653e7d1834bf3927bd619b7d62c220d807ba'),
    (14, 1, 3, 460978, 'Infinita08', 'djembe_roll.wav', '3add5116f4a53496aa15c44e4b05e8a52619a77efac23016342b9a52d85133a9'),
    (15, 0, 0, 54025, 'domingus', 'DJEMBE_TICK.wav', '9f2f06268bf47ffd4a5b8f46b9a7c1e944515953d4ddaf3496c0e0489d84fbc2'),
    (15, 0, 1, 158921, 'carlmartin', 'Jembay Hit 1 Rim closed bot.wav', '4ba167060d3cf438214e4ebcd57dccc34334dc85a2441511c2a237cee34e7f70'),
    (15, 0, 2, 158942, 'carlmartin', 'Jembay Hit 2 Rim closed bot.wav', '7933ab329fc8bb1957d16a39ad01025dd1b3e4bec6e038f50e34fdc8fea43cf5'),
]
SOURCES = {'adjembe': ('freesound.org (CC0 1.0) : carlmartin, Infinita08, domingus', 'apercus-hq-2026-12-10'),
           'akora': ('KH Music Pro : tools/kora_model.py (modele physique)', 'kora-model-v1')}
SETTINGS = {'adjembe': (1, 4, '128k'), 'akora': (1, 6, '128k')}


def jobs():
    for pad, layer, rr, sid, user, title, sha in DJEMBE:
        yield 'adjembe', pad, layer, rr, f'freesound/{sid}.mp3'
    piv = kora_model.PIVOTS
    for midi, layer, variant, rel in kora_model.rows():
        i = piv.index(midi)
        lo = 0 if i == 0 else midi - 1
        hi = 127 if i == len(piv) - 1 else midi + 1
        yield 'akora', midi, layer, variant, rel, {'lo': lo, 'hi': hi}


def fetch(bank, path, cache: Path):
    """Fichier source dans le cache : aperçu freesound vérifié par son empreinte, ou note de kora calculée."""
    if bank == 'akora':
        folder = cache / 'akora' / SOURCES['akora'][1]
        dest = folder / path
        if not dest.exists(): kora_model.render_one(folder, path)
        return dest
    sid = int(path.split('/')[1].split('.')[0])
    row = next(r for r in DJEMBE if r[3] == sid)
    dest = cache / 'adjembe' / path
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        url = CDN.format(sid // 1000, sid, USERS[row[4]])
        subprocess.run(['curl', '-fsSL', '--retry', '3', '--connect-timeout', '20', '-A', 'Mozilla/5.0', url, '-o', str(dest)], check=True)
    if hashlib.sha256(dest.read_bytes()).hexdigest() != row[6]:
        raise ValueError('Aperçu freesound modifié : ' + path)
    return dest


def notices(bank, folder: Path):
    """SOURCE-LICENSE et SOURCE-README.md de chaque banque V39."""
    if bank == 'adjembe':
        folder.joinpath('SOURCE-LICENSE').write_text(
            'Creative Commons Zero 1.0 Universal (CC0 1.0) — domaine public.\nhttps://creativecommons.org/publicdomain/zero/1.0/\n'
            'Licence de chaque son lue sur freesound.org le 10/12/2026.\n')
        lines = ['Djembé — frappes publiées sous CC0 1.0 sur freesound.org.', '',
                 'Aperçus publics (MP3 128 kbit/s) ; empreintes SHA256 dans tools/african_banks.py.', '']
        for pad, layer, rr, sid, user, title, sha in DJEMBE:
            lines.append(f'pad {pad:2d} nuance {layer} variante {rr} : https://freesound.org/people/{user}/sounds/{sid}/ — « {title} »')
        folder.joinpath('SOURCE-README.md').write_text('\n'.join(lines) + '\n')
    else:
        folder.joinpath('SOURCE-LICENSE').write_text(
            'Kora modélisée par KH Music Pro (tools/kora_model.py) : calculée, aucun enregistrement d\'autrui.\n'
            'Mêmes droits que le reste de KH Music Pro.\n')
        folder.joinpath('SOURCE-README.md').write_text(
            'Kora (V39) — modèle physique : cordes de nylon pincées (partiels inharmoniques, deux plans de vibration),\n'
            'bruit de doigt, calebasse et peau de vache (banc de résonances). 15 notes-pivots de Fa2 à Si5 (tous les\n'
            'trois demi-tons), 3 nuances, 2 pincements par nuance. Reconstruction : python3 tools/build-expressive-banks.py.\n')
