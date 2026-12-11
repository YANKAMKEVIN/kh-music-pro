#!/usr/bin/env python3
"""Rebuild redistributable expressive banks. Requires Python 3, curl and ffmpeg
(and, for banks published as 7z archives, the `py7zr` Python module or the `7z` command).

Pinned upstream revisions, source/output SHA256 and transformations are recorded.
Downloads are cached outside the repo; no third-party code is executed.
"""
import array
import concurrent.futures
import hashlib
import json
import math
import pathlib
import re
import subprocess
import sys
import tempfile
import urllib.parse
import uuid

from expressive_manifest import read_manifest, write_manifest
import african_banks as AF   # V39 : djembé (freesound, CC0) et kora (modèle physique)

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/banks'
CACHE = pathlib.Path(tempfile.gettempdir()) / 'kh-expressive-sources'
SOURCES = {
    'salamander': ('sfzinstruments/SalamanderGrandPiano', '3382bf9496bba2486f5ab0de55a264d1dfc38404'),
    'studio_drums': ('sfzinstruments/virtuosity_drums', '9f04cf9a734527edfbb0a4eee1f674e45bbf71bc'),
    'wurli': ('sfzinstruments/GregSullivan.E-Pianos', '8c3e581acda3594b553948ff0222d4f84a698376'),
    'fashionbass': ('sfzinstruments/karoryfer.fashionbass', '0703973b300a6bacb837602be9b588ab64732a72'),
    'percussion': ('sgossner/VCSL', 'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e'),
    'fsbs_guitar': ('freepats/electric-guitar-FSBS-clean', '2026-08-07'),
}
# V36 : orchestre de chambre VSCO 2 CE (CC0). Échantillons sur `master`, mappages SFZ sur la branche `SFZ`.
VSCO = ('sgossner/VSCO-2-CE', '440300901dfe9275fd84e0b7763af1f8443ae62e')
VSCO_SFZ = '6dd651d55dde97fd4028699be9d4481f26917891'
# banque : (mappages SFZ, [(note-pivot min, max)] par mappage pour composer un ensemble, canaux, secondes, débit)
ORCH = {
    'ostrings': (['CelloEnsSusVib.sfz', 'ViolaEnsSusVib.sfz', 'ViolinEnsSusVib.sfz'], [(0, 54), (55, 66), (67, 127)], 2, 8, '128k'),
    'ospic': (['CelloEnsSpic.sfz', 'ViolaEnsSpic.sfz', 'ViolinEnsSpic.sfz'], [(0, 54), (55, 66), (67, 127)], 2, 2, '128k'),
    'opizz': (['CelloEnsPizz.sfz', 'ViolaEnsPizz.sfz', 'ViolinEnsPizz.sfz'], [(0, 54), (55, 66), (67, 127)], 2, 3, '128k'),
    'oviolin': (['SViolinVib.sfz'], None, 2, 8, '128k'),
    'ocellos': (['CelloEnsSusVib.sfz'], None, 2, 8, '128k'),
    'obass': (['ContrabassSusVB.sfz'], None, 2, 8, '128k'),
    'obasspizz': (['ContrabassPizz.sfz'], None, 2, 4, '128k'),
    'otrumpet': (['TrumpetSus.sfz'], None, 1, 8, '128k'),
    'otrombone': (['TromboneSus.sfz'], None, 1, 8, '128k'),
    'ohorn': (['FHornSus.sfz'], None, 1, 8, '128k'),
    'otuba': (['TubaSus.sfz'], None, 1, 8, '128k'),
    'oflute': (['FluteSusVib.sfz'], None, 1, 8, '128k'),
    'oclarinet': (['ClarinetSus.sfz'], None, 1, 8, '128k'),
    'ooboe': (['OboeSusVib.sfz'], None, 1, 8, '128k'),
    'obassoon': (['BassoonSus.sfz'], None, 1, 8, '128k'),
    'oharp': (['Harp.sfz'], None, 2, 8, '128k'),
    'otimpani': (['Timpani.sfz'], None, 2, 6, '128k'),
    'oglock': (['Glockenspiel.sfz'], None, 2, 4, '128k'),
    'oxylo': (['Xylophone.sfz'], None, 2, 3, '128k'),
    'omarimba': (['Marimba.sfz'], None, 2, 4, '128k'),
    'obells': (['TubularBells.sfz'], None, 2, 8, '128k'),
    'otrem': (['CelloEnsTrem.sfz', 'ViolaEnsTrem.sfz', 'ViolinEnsTrem.sfz'], [(0, 54), (55, 66), (67, 127)], 2, 8, '128k'),
    'otrumpetmute': (['TrumpetStraightMuteSus.sfz'], None, 1, 8, '128k'),
    'obrassstac': (['TubaStac.sfz', 'TromboneStac.sfz', 'FHornStac.sfz', 'TrumpetStac.sfz'], [(0, 40), (41, 52), (53, 64), (65, 127)], 1, 2, '128k'),
    'owindstac': (['BassoonStac.sfz', 'ClarinetStac.sfz', 'OboeStac.sfz', 'FluteStac.sfz'], [(0, 52), (53, 64), (65, 76), (77, 127)], 1, 2, '128k'),
    'opiccolo': (['PiccoloSus.sfz'], None, 1, 8, '128k'),
    'oupright': (['UprightPiano.sfz'], None, 2, 8, '128k'),
    # V38 : instruments africains et saxophone ténor de VCSL (CC0), mappages SFZ de la branche `sfz` (échantillons au même endroit).
    'abalafon': (['Idiophones/Struck Idiophones/Balafon - Traditional Mallet.sfz'], None, 2, 4, '128k'),
    'akalimba': (['Idiophones/Plucked Idiophones/Kalimba, Kenya.sfz'], None, 2, 5, '128k'),
    'ambira': (['Idiophones/Plucked Idiophones/Mbira dzaVadzimu Nyamaropa, Zimbabwe, Low B.sfz'], None, 2, 6, '128k'),
    'osaxtenor': (['Aerophones/Reed Aerophones/Tenor Saxophone - Vibrato.sfz'], None, 1, 8, '128k'),
}
VCSL_SFZ = ('sgossner/VCSL', 'dfcf4a4918771eee884b96ad4493de82ef84daf6')
VCSL_BANKS = {'abalafon', 'akalimba', 'ambira', 'osaxtenor'}
# Instruments transpositeurs : la source les range à la note écrite, ils sonnent une octave plus haut (mesuré).
# Dans KH Music Pro, une touche joue la note qui sonne.
ORCH_SHIFT = {'oglock': 12, 'oxylo': 12, 'opiccolo': 12}
# Timbales : les fûts enregistrés sont accordés à côté de leur note ; écart du ton principal mesuré
# (pic du spectre, médiane des nuances et variantes, à 5 cents près) et corrigé à la lecture.
ORCH_TUNE = {'otimpani': {42: 54, 46: -81, 49: -49, 52: -42, 54: -59}}
# V38 : balafon, kalimba et mbira ne sont pas accordés au tempérament égal (et le balafon est livré sans « tune »).
# Écart mesuré par enregistrement (pic du spectre près de la note, 80 ms après l'attaque, accord de la source compris),
# corrigé à la lecture dès 8 cents. Clé : nom du fichier source.
ORCH_FIX = {
    'abalafon': {'EthnicXylo_tradM_C#3_vl1_rr1_Mid.wav': -11, 'EthnicXylo_tradM_C#3_vl2_rr1_Mid.wav': -11, 'EthnicXylo_tradM_C#3_vl3_rr1_Mid.wav': -10,
                 'EthnicXylo_tradM_F3_vl1_rr1_Mid.wav': -19, 'EthnicXylo_tradM_F3_vl2_rr1_Mid.wav': -19, 'EthnicXylo_tradM_F3_vl3_rr1_Mid.wav': -17,
                 'EthnicXylo_tradM_F5_vl1_rr1_Mid.wav': 14, 'EthnicXylo_tradM_F5_vl2_rr1_Mid.wav': 14, 'EthnicXylo_tradM_F5_vl3_rr1_Mid.wav': 14},
    'akalimba': {'Mbira6_Normal_MainSpirit_B2_k8_vl3_rr2.wav': 8, 'Mbira6_Normal_MainSpirit_C#3_k7_vl3_rr2.wav': 10, 'Mbira6_Normal_MainSpirit_D#3_k6_vl3_rr2.wav': -16,
                 'Mbira6_Normal_MainSpirit_F#3_k10_vl3_rr2.wav': -13, 'Mbira6_Normal_MainSpirit_F#3_k5_vl3_rr2.wav': 21, 'Mbira6_Normal_MainSpirit_B3_k12_vl3_rr2.wav': -10,
                 'Mbira6_Normal_MainSpirit_C#4_k2_vl3_rr2.wav': -19, 'Mbira6_Normal_MainSpirit_D#4_k13_vl3_rr2.wav': -27, 'Mbira6_Normal_MainSpirit_A4_k1_vl3_rr2.wav': -8},
    'ambira': {'MBira4_pluck_Main_A#1_14_50_100_rr1.wav': -37, 'MBira4_pluck_Main_D#2_12_50_100_rr2.wav': 20, 'MBira4_pluck_Main_E2_10_50_100_rr3.wav': -16,
               'MBira4_pluck_Main_F#2_8_50_100_rr2.wav': -10, 'MBira4_pluck_Main_G#2_6_50_100_rr1.wav': 8, 'MBira4_pluck_Main_A2_4_50_100_rr2.wav': -19,
               'MBira4_pluck_Main_B2_13_50_100_rr3.wav': -31, 'MBira4_pluck_Main_D#3_15_50_100_rr1.wav': -12, 'MBira4_pluck_Main_G#3_7_50_100_rr2.wav': 20,
               'MBira4_pluck_Main_E4_19_50_100_rr2.wav': 30, 'MBira4_pluck_Main_A4_22_50_100_rr3.wav': -15, 'MBira4_pluck_Main_B4_23_50_100_rr3.wav': -17,
               'MBira4_pluck_Main_C#5_24_50_100_rr5.wav': -44},
}
# Lame la plus aiguë de la kalimba (Si4) : l'enregistrement ne contient que la résonance des autres lames, pas sa note. Écartée ;
# le La4 couvre le haut du clavier.
ORCH_SKIP = {'akalimba': {'Mbira6_Normal_MainSpirit_B4_k15_vl3_rr2.wav'}}
for _bank in ORCH: SOURCES[_bank] = VCSL_SFZ if _bank in VCSL_BANKS else VSCO
SOURCES.update(AF.SOURCES)
# Banks published only as release archives: URL, SHA256 of the archive, folder inside it.
ARCHIVES = {
    'fsbs_guitar': ('https://github.com/freepats/electric-guitar-FSBS-clean/releases/download/2026-08-07/EGuitarFSBS-clean-SFZ+FLAC-20260807.7z',
                    'a929a3cbfc8289e325be56dab49f5fd560bbc3995c40b69f8f05caee380e8be3', 'EGuitarFSBS-clean SFZ+FLAC-20260807'),
}
SETTINGS = {'salamander': (2, 12, '192k'), 'studio_drums': (1, 6, '128k'),
            'wurli': (1, 8, '160k'), 'fashionbass': (1, 6, '160k'), 'percussion': (1, 6, '128k'),
            'fsbs_guitar': (1, 6, '160k'), **{b: v[2:] for b, v in ORCH.items()}, **AF.SETTINGS}
previous_file = OUT / 'expressive-provenance.json'
PREVIOUS = json.loads(previous_file.read_text()) if previous_file.exists() else {}
PREVIOUS_SAMPLES = {r['file']: r for r in PREVIOUS.get('samples', [])}


def unpack(bank):
    url, sha, inner = ARCHIVES[bank]
    root = CACHE / bank / sha
    done = root / '.extracted'
    if not done.exists():
        root.mkdir(parents=True, exist_ok=True)
        archive = root / 'source.7z'
        if not archive.exists() or hashlib.sha256(archive.read_bytes()).hexdigest() != sha:
            subprocess.run(['curl', '-fsSL', '--retry', '3', '--connect-timeout', '20', url, '-o', str(archive)], check=True)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != sha:
            raise ValueError('Archive checksum mismatch: ' + url)
        try:
            import py7zr
            with py7zr.SevenZipFile(archive) as z: z.extractall(root)
        except ImportError:
            subprocess.run(['7z', 'x', '-y', '-o' + str(root), str(archive)], check=True, stdout=subprocess.DEVNULL)
        done.write_text('ok')
    return root / inner


def download(bank, path):
    if bank in AF.SOURCES:
        return AF.fetch(bank, path, CACHE)
    if bank in ARCHIVES:
        return unpack(bank) / path
    repo, ref = SOURCES[bank]
    dest = CACHE / bank / ref / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.exists():
        url = f'https://raw.githubusercontent.com/{repo}/{ref}/' + urllib.parse.quote(path)
        tmp = dest.with_name(dest.name + '.' + uuid.uuid4().hex + '.download')
        subprocess.run(['curl', '-fsSL', '--retry', '3', '--connect-timeout', '20', url, '-o', str(tmp)], check=True)
        tmp.replace(dest)
    return dest


def vsco_sfz(name):
    """Mappage SFZ de la branche `SFZ` (données lues, jamais exécutées), mis en cache."""
    dest = CACHE / 'vsco-sfz' / VSCO_SFZ / name
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        url = f'https://raw.githubusercontent.com/{VSCO[0]}/{VSCO_SFZ}/' + urllib.parse.quote(name)
        subprocess.run(['curl', '-fsSL', '--retry', '3', '--connect-timeout', '20', url, '-o', str(dest)], check=True)
    return dest.read_text(errors='replace')


def sfz_regions(text):
    """Régions d'un SFZ, opcodes de <control>/<global>/<group> hérités (un opcode par ligne ou plusieurs)."""
    scopes, regions, mode = {'<control>': {}, '<global>': {}, '<group>': {}}, [], None
    for line in text.splitlines():
        line = line.split('//')[0].strip()
        for token in re.split(r'(<\w+>)', line):
            token = token.strip()
            if not token: continue
            if token.startswith('<'):
                mode = token
                if token == '<group>': scopes['<group>'] = {}
                if token == '<region>': regions.append({}); 
                continue
            target = regions[-1] if mode == '<region>' else scopes.setdefault(mode, {})
            for k, v in re.findall(r'(\w+)=(.*?)(?=\s+\w+=|$)', token): target[k] = v.strip()
            if mode == '<region>': regions[-1]['__inherit'] = {**scopes['<control>'], **scopes['<global>'], **scopes['<group>']}
    out = []
    for r in regions:
        merged = {**r.pop('__inherit', {}), **r}
        out.append(merged)
    return out


def orch_bank(bank):
    """Notes, nuances et variantes d'une banque VSCO : (pivot, couche, variante, chemin source, méta) + fins de nuances."""
    maps, bands = ORCH[bank][0], ORCH[bank][1]
    rows = []
    for i, name in enumerate(maps):
        # VCSL : chemins d'échantillons relatifs au dossier du mappage.
        text, folder = (download(bank, name).read_text(errors='replace'), name.rsplit('/', 1)[0] + '/') if bank in VCSL_BANKS else (vsco_sfz(name), '')
        for r in sfz_regions(text):
            if 'sample' not in r or 'pitch_keycenter' not in r: continue
            key = int(r['pitch_keycenter'])
            if bands and not (bands[i][0] <= key <= bands[i][1]): continue
            path = folder + (r.get('default_path', '') + r['sample']).replace('\\', '/')
            base = path.rsplit('/', 1)[-1]
            if base in ORCH_SKIP.get(bank, ()): continue
            shift, fix = ORCH_SHIFT.get(bank, 0), ORCH_TUNE.get(bank, {}).get(key, 0) + ORCH_FIX.get(bank, {}).get(base, 0)
            rr = int(r.get('seq_position', 1)) - 1
            if 'lorand' in r: rr = round(float(r['lorand']) * 4)   # variantes au hasard (0, 0,25…) : rangées dans l'ordre
            rows.append(dict(key=key + shift, lo=int(r.get('lokey', key)) + shift, hi=int(r.get('hikey', key)) + shift, lovel=int(r.get('lovel', 0)), hivel=int(r.get('hivel', 127)),
                             rr=rr, tune=float(r.get('tune', 0)) + fix, path=path))
    # Couches : toutes les bornes hautes de nuance de la source ; une région couvre chaque couche comprise dans sa plage.
    ends = sorted({r['hivel'] for r in rows})
    starts = [0] + [e + 1 for e in ends[:-1]]
    entries = []
    for r in rows:
        for layer, (a, b) in enumerate(zip(starts, ends)):
            if a >= r['lovel'] and b <= r['hivel']: entries.append({**r, 'layer': layer})
    # Variantes renumérotées 0, 1… par note et couche.
    groups = {}
    for e in entries: groups.setdefault((e['key'], e['layer']), []).append(e)
    for g in groups.values():
        for n, e in enumerate(sorted(g, key=lambda e: (e['rr'], e['path']))): e['rr'] = n
    if bands:
        # Ensemble composé : chaque couche reçoit des zones jointives entre ses notes-pivots.
        for layer in range(len(ends)):
            roots = sorted({e['key'] for e in entries if e['layer'] == layer})
            for e in entries:
                if e['layer'] != layer: continue
                i = roots.index(e['key'])
                e['lo'] = 0 if i == 0 else (roots[i - 1] + e['key']) // 2 + 1
                e['hi'] = 127 if i == len(roots) - 1 else (e['key'] + roots[i + 1]) // 2
    else:
        # Zones de la source ; les notes extrêmes s'étendent jusqu'au bout du clavier (transposées, comme les autres banques).
        low, high = min(x['lo'] for x in entries), max(x['hi'] for x in entries)
        for e in entries: e['lo'], e['hi'] = (0 if e['lo'] == low else e['lo']), (127 if e['hi'] == high else e['hi'])
    return entries, [round(e / 127, 6) for e in ends]


def jobs():
    names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    for midi in range(21, 109, 3):
        note = names[midi % 12] + str(midi // 12 - 1)
        for layer, velocity in enumerate([4, 8, 12, 16]):
            yield 'salamander', midi, layer, 0, f'Samples/{note}v{velocity}.flac'
    # Four velocity layers where present; three genuine repetitions for cymbals,
    # kick and percussion. Snare/toms have distinct dynamics, not round robins.
    definitions = [
        ('kickmic/kick/kickmic_kick_snon_vl{}_rr{}.flac', [1, 2, 3, 4], 3),
        ('oh/snare/oh_snare_center_vl{}.flac', [9, 18, 27, 36], 1),
        ('oh/snare/oh_snare_rimshot_vl{}.flac', [3, 6, 9, 12], 1),
        ('oh/hh/oh_hh_closed_vl{}_rr{}.flac', [1, 2, 3, 4], 3),
        ('oh/hh/oh_hh_open_vl{}_rr{}.flac', [1, 2, 3, 4], 3),
        ('oh/ltom/oh_ltom_center_vl{}.flac', [4, 8, 12, 16], 1),
        ('oh/snare/oh_snare_crossstick_vl{}.flac', [4, 8, 12, 16], 1),
        ('perc/close/cowbell/Cowbell1_Normal_v{}_rr{}_Close.wav', [1, 2, 3], 3),
        ('kickmic/kick/kickmic_kick_snoff_vl{}_rr{}.flac', [1, 2, 3, 4], 3),
        ('oh/snare/oh_snare_muted_vl{}.flac', [4, 8, 12, 16], 1),
        ('oh/htom/oh_htom_offcenter_vl{}.flac', [4, 8, 12, 16], 1),
        ('oh/htom/oh_htom_center_vl{}.flac', [4, 8, 12, 16], 1),
        ('perc/close/shaker/LShaker_Shake1D_rr{}_Close.wav', [0], 3),
        ('oh/crash/oh_crash_crash_vl{}_rr{}.flac', [1, 2, 3], 3),
        ('oh/ride/oh_ride_ride_vl{}_rr{}.flac', [1, 2, 3], 3),
        ('perc/close/conga/Conga_22_HitN_{}_rr{}_Close.wav', ['1_50', '51_100', '101_127'], 3),
    ]
    for pad, (pattern, layers, repeats) in enumerate(definitions):
        for layer, v in enumerate(layers):
            for rr in range(repeats):
                args = [rr + 1] if pad == 12 else [v, rr + 1]
                yield 'studio_drums', pad, layer, rr, 'Samples/' + pattern.format(*args)

    # Read data, not code: preserve the Wurlitzer's original key zones and tuning.
    sfz = download('wurli', 'Wurlitzer EP200/Wurlitzer EP200.sfz').read_text()
    layer, regions = -1, {}
    for line in sfz.splitlines():
        if line.strip() == '<group>': layer += 1
        if not line.startswith('<region>'): continue
        fields = dict(re.findall(r'(\w+)=([^\s]+)', line))
        key = int(fields['pitch_keycenter']); tag = (key, layer)
        lo, hi = int(fields['lokey']), int(fields['hikey'])
        if tag in regions:
            regions[tag][0]['lo'] = min(regions[tag][0]['lo'], lo)
            regions[tag][0]['hi'] = max(regions[tag][0]['hi'], hi)
            continue
        regions[tag] = ({'lo': lo, 'hi': hi, 'tune': float(fields.get('tune', 0))}, fields['sample'].replace('$EXT', 'flac'))
    for (key, layer), (meta, sample) in sorted(regions.items()):
        yield 'wurli', key, layer, 0, 'Wurlitzer EP200/Samples/' + sample, meta

    # Only normal plucked notes; no key-switches, string noises or shifty effect.
    sfz = download('fashionbass', 'fashionbass_clean.sfz').read_text()
    for block in sfz.split('<group>')[1:]:
        root = re.search(r'pitch_keycenter=(\d+)', block)
        if not root: continue
        key = int(root[1])
        if key > 72: continue
        lo, hi = (int(re.search(name + r'=(\d+)', block)[1]) for name in ['lokey', 'hikey'])
        for region in block.split('<region>')[1:]:
            sample = re.search(r'sample=(notes\\[^\s]+)', region)
            if not sample: continue
            source = sample[1].replace('\\', '/')
            match = re.search(r'_(pp|p|mf|f|ff)_rr(\d+)\.wav$', source)
            if not match or int(match[2]) > 2: continue
            yield 'fashionbass', key, ['pp','p','mf','f','ff'].index(match[1]), int(match[2])-1, source, {'lo': lo, 'hi': hi}

    # Clean Fender guitar (FreePats FSBS, CC0): soft and normal pluck layers, two of the four takes.
    sfz = download('fsbs_guitar', 'EGuitarFSBS-clean bridge 20260807.sfz').read_text()
    for block in sfz.split('<group>')[1:]:
        fields = dict(re.findall(r'(\w+)=([^\s]+)', block.split('<region>')[0]))
        if 'key' in fields: fields.update(pitch_keycenter=fields['key'], lokey=fields['key'], hikey=fields['key'])
        key, lo, hi = int(fields['pitch_keycenter']), int(fields['lokey']), int(fields['hikey'])
        # a note recorded at one dynamic only (some high notes) serves both layers, as in the source
        layers = [0] if 'hivel' in fields else [1] if 'lovel' in fields else [0, 1]
        for rr, region in enumerate(block.split('<region>')[1:3]):
            sample = re.search(r'sample=([^\n]+\.flac)', region)[1].strip()
            for layer in layers:
                yield 'fsbs_guitar', key, layer, rr, sample, {'lo': lo, 'hi': hi}

    # 16 named percussion pads; every variant is an actual source recording.
    mem = 'Membranophones/Struck Membranophones/'
    idi = 'Idiophones/Struck Idiophones/'
    definitions = [
        (mem+'Conga/Tumba_HitN_v{}_rr{}_Sum.wav', [1,2,3,4], 2),
        (mem+'Conga/Conga_HitN_v{}_rr{}_Sum.wav', [1,2,3], 2),
        (mem+'Conga/Conga_HitFM_v{}_rr{}_Sum.wav', [1,2], 2),
        (mem+'Conga/Quinto_HitN_v{}_rr{}_Sum.wav', [1,2,3], 2),
        (mem+'Bongos/BongoL_Hit1_v{}_rr{}_Mid.wav', [1,2,3], 2),
        (mem+'Bongos/BongoH_Hit1_v{}_rr{}_Mid.wav', [1,2,3], 2),
        (mem+'Bongos/BongoL_HitMuted2_v{}_rr{}_Mid.wav', [1,2,3], 2),
        (mem+'Bongos/BongoH_HitMuted1_v{}_rr{}_Mid.wav', [1,2,3], 2),
        (mem+'Darbuka/Darbuka_1_hit_vl{}_rr{}.wav', [1,2], 2),
        (mem+'Darbuka/Darbuka_2_hit_vl{}_rr{}.wav', [1,2], 2),
        (idi+'Claves/Claves1_Hit_v{}_rr{}_Mid.wav', [1,2,3], 1),
        (idi+'Claves/Claves2_Hit_v{}_rr{}_Mid.wav', [1,2,3], 1),
        (idi+'Shaker, Small/Mid_ShakerDouble_Down_rr{}.wav', [0], 2),
        (idi+'Tambourine 1/Tamb1_Hit_v{}_rr{}_Mid.wav', [1,2], 1),
        (idi+'Guiro/Guiro_Hit_rr{}_Mid.wav', [0], 2),
        (idi+'Triangles/Triangle3_Hit_v{}_rr{}_Mid.wav', [1,2], 2),
    ]
    for pad, (pattern, levels, repeats) in enumerate(definitions):
        for layer, level in enumerate(levels):
            for rr in range(repeats):
                args = [rr+1] if pad in (12,14) else [level,rr+1]
                yield 'percussion', pad, layer, rr, pattern.format(*args)

    for bank in ORCH:
        for e in orch_bank(bank)[0]:
            meta = {'lo': e['lo'], 'hi': e['hi']}
            if e['tune']: meta['tune'] = e['tune']
            yield bank, e['key'], e['layer'], e['rr'], e['path'], meta
    yield from AF.jobs()


def convert(job):
    bank, key, layer, rr, source, *metadata = job
    extra = metadata[0] if metadata else {}
    relative = f'{bank}/{key}_{layer}_{rr}.mp3'
    dest = OUT / relative
    old = PREVIOUS_SAMPLES.get(relative)
    if '--force' not in sys.argv and old and (bank != 'percussion' and bank not in ORCH and bank not in AF.SOURCES or 'preGain' in old) and old['source'] == source and dest.exists() and PREVIOUS.get('sources', {}).get(bank, {}).get('revision') == SOURCES[bank][1] and hashlib.sha256(dest.read_bytes()).hexdigest() == old['sha256']:
        return {**old, **extra}
    raw = download(bank, source)
    dest.parent.mkdir(parents=True, exist_ok=True)
    channels, seconds, bitrate = SETTINGS[bank]
    pre_gain = 1.0
    if bank == 'percussion' or bank in ORCH or bank in AF.SOURCES:
        # Some VCSL/VSCO recordings are very quiet: amplify before lossy encoding.
        data = array.array('f'); data.frombytes(subprocess.check_output(['ffmpeg','-hide_banner','-loglevel','error','-i',str(raw),'-ac',str(channels),'-ar','44100','-t',str(seconds),'-f','f32le','-']))
        raw_peak = max(map(abs, data))
        if raw_peak < 1e-7: raise ValueError('Silent source: ' + source)
        pre_gain = min(10000, 0.7 / raw_peak)
        extra['preGain'] = pre_gain
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(raw),
                    '-ac', str(channels), '-ar', '44100', '-t', str(seconds),
                    '-af', f'volume={pre_gain},afade=t=out:st={seconds - 0.15}:d=0.15',
                    '-codec:a', 'libmp3lame', '-b:a', bitrate, str(dest)], check=True)
    pcm = subprocess.check_output(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(dest), '-f', 'f32le', '-'])
    floats = array.array('f'); floats.frombytes(pcm)
    peak = max(map(abs, floats))
    if peak < 1e-5 or not math.isfinite(peak):
        raise ValueError(f'Silent/invalid source: {source}')
    # Detect onset across both channels, retaining 1 ms before the transient.
    threshold = max(0.00005, peak * 0.005)
    first = next(i // channels for i, x in enumerate(floats) if abs(x) >= threshold)
    frames = len(floats) // channels
    # RMS of the attack: match layers in loudness, leaving velocity to control
    # amplitude, while retaining their genuinely different recorded timbres.
    end = min(frames, first + 17640)
    rms = math.sqrt(sum(x*x for x in floats[first*channels:end*channels]) / max(1, (end-first)*channels))
    gain = min(0.85 / peak, 0.12 / max(1e-6, rms))
    return dict(bank=bank, key=key, layer=layer, rr=rr, file=relative,
                off=round(max(0, first - 44) / 44100, 7), gain=round(gain, 7),
                source=source, sourceSha256=hashlib.sha256(raw.read_bytes()).hexdigest(),
                sha256=hashlib.sha256(dest.read_bytes()).hexdigest(), bytes=dest.stat().st_size,
                duration=round(frames / 44100, 4), channels=channels, **extra)


def main():
    # --only=adjembe,akora (banques V39 seulement) : ne reconstruit que celles-ci ; les autres gardent fichiers, manifeste et provenance.
    only = next((a.split('=', 1)[1].split(',') for a in sys.argv if a.startswith('--only=')), None)
    for bank in SOURCES:
        if only and bank not in only: continue
        dest = OUT / bank; dest.mkdir(parents=True, exist_ok=True)
        if bank in AF.SOURCES:
            AF.notices(bank, dest); continue
        names = ['LICENSE.txt', 'README.txt'] if bank == 'fsbs_guitar' else ['LICENSE'] + ([] if bank == 'fashionbass' else ['README.md'])
        for name in names:
            # La branche `sfz` de VCSL n'a pas de LICENSE : même dépôt, celle de `master` (CC0).
            src = 'percussion' if bank in VCSL_BANKS and name == 'LICENSE' else bank
            (dest / ('SOURCE-' + name)).write_bytes(download(src, name).read_bytes())
        if bank == 'fashionbass':
            (dest / 'SOURCE-README.md').write_text('Fashionbass by Karoryfer Samples — CC0 1.0.\nSource repository has no README; this notice is generated by KH Music Pro.\nhttps://github.com/sfzinstruments/karoryfer.fashionbass\nNormal plucked notes from fashionbass_clean.sfz, 5 dynamics, 2 repetitions.\n')
        mappings = {'wurli': 'Wurlitzer EP200/Wurlitzer EP200.sfz', 'fashionbass': 'fashionbass_clean.sfz', 'fsbs_guitar': 'EGuitarFSBS-clean bridge 20260807.sfz'}
        if bank in mappings: (dest / 'SOURCE-MAPPING.sfz').write_bytes(download(bank, mappings[bank]).read_bytes())
    tasks = [t for t in AF.jobs() if t[0] in only] if only else list(jobs())
    # Banques VSCO : un enregistrement qui sert plusieurs nuances n'est converti et livré qu'une fois.
    first, unique = {}, []
    for t in tasks:
        if t[0] in ORCH and (t[0], t[4]) in first: continue
        if t[0] in ORCH: first[(t[0], t[4])] = t
        unique.append(t)
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        done = dict(zip([id(t) for t in unique], pool.map(convert, unique)))
    records = []
    for t in tasks:
        if t[0] in ORCH:
            base = done[id(first[(t[0], t[4])])]
            records.append({**base, 'key': t[1], 'layer': t[2], 'rr': t[3], **(t[5] if len(t) > 5 else {})})
        else: records.append(done[id(t)])
    if only: records = [r for r in PREVIOUS['samples'] if r['bank'] not in only] + records
    banks = {}
    kept = read_manifest() if only else {}
    for bank in SOURCES:
        if only and bank not in only:
            banks[bank] = kept[bank]; continue
        rows = [r for r in records if r['bank'] == bank]
        banks[bank] = dict(kind='drums' if bank in ('studio_drums','percussion','adjembe') else 'instrument',
                           samples=[{k: r[k] for k in ['key', 'layer', 'rr', 'file', 'off', 'gain','lo','hi','tune'] if k in r} for r in rows])
        if bank == 'wurli': banks[bank]['velocityEnds'] = [37/127,65/127,89/127,1]
        if bank == 'fashionbass': banks[bank]['velocityEnds'] = [40/127,65/127,85/127,110/127,1]
        if bank == 'fsbs_guitar': banks[bank]['velocityEnds'] = [92/127, 1]
        if bank in ORCH: banks[bank]['velocityEnds'] = orch_bank(bank)[1]
        if bank == 'akora': banks[bank]['velocityEnds'] = AF.kora_model.VELOCITY_ENDS
    write_manifest(banks)   # un fichier par banque dans src/audio/expressive/ (tools/expressive_manifest.py)
    provenance = dict(sources={k: dict(repository=v[0], revision=v[1], **({'archive': ARCHIVES[k][0], 'archiveSha256': ARCHIVES[k][1]} if k in ARCHIVES else {})) for k, v in SOURCES.items()},
                      conversion='ffmpeg/libmp3lame; 44.1kHz; final150ms fade; runtime gain/onset/tuning metadata', settings=SETTINGS,
                      samples=records)
    (OUT / 'expressive-provenance.json').write_text(json.dumps(provenance, indent=2) + '\n')
    credits = (ROOT / 'tools/expressive-credits.txt').read_text()
    general = OUT / 'CREDITS.txt'
    previous = general.read_text().split('Banques expressives V17 (0.17.0)', 1)[0].rstrip() if general.exists() else ''
    general.write_text(previous + '\n\n' + credits)
    print(f'{len(records)} samples, {sum(r["bytes"] for r in records)/1e6:.1f} MB')


if __name__ == '__main__':
    main()
