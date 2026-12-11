#!/usr/bin/env python3
"""Offline integrity check of every shipped expressive sample and its mapping."""
import hashlib
import json
from pathlib import Path

from expressive_manifest import read_manifest

root = Path(__file__).resolve().parents[1]
# V36 : orchestre de chambre VSCO 2 CE (CC0) ; nombre d'entrées (note, nuance, variante) par banque.
ORCH = {'ostrings': 48, 'ospic': 64, 'opizz': 64, 'oviolin': 30, 'ocellos': 39, 'obass': 26, 'obasspizz': 56, 'otrumpet': 20,
        'otrombone': 44, 'ohorn': 66, 'otuba': 27, 'oflute': 20, 'oclarinet': 33, 'ooboe': 18, 'obassoon': 26, 'oharp': 23,
        'otimpani': 40, 'oglock': 6, 'oxylo': 8, 'omarimba': 10, 'obells': 4, 'otrem': 32, 'otrumpetmute': 16,
        'obrassstac': 192, 'owindstac': 144, 'opiccolo': 5, 'oupright': 69,
        # V38 : VCSL (CC0) — balafon, kalimba, mbira, saxophone ténor
        'abalafon': 18, 'akalimba': 14, 'ambira': 24, 'osaxtenor': 19}
# V39 : djembé (freesound, CC0 ; batterie de 16 pads) et kora (modèle physique, instrument joué)
V39 = {'adjembe': 82, 'akora': 90}
base = root / 'public/banks'
provenance = json.loads((base / 'expressive-provenance.json').read_text())
manifest = read_manifest()
seen = set()
for row in provenance['samples']:
    file = base / row['file']
    assert file.is_file(), file
    data = file.read_bytes()
    assert len(data) == row['bytes'] and hashlib.sha256(data).hexdigest() == row['sha256'], file
    assert 0 <= row['off'] < row['duration'] and 0 < row['gain'] < 100, file
    limit = {'salamander': 12.1, 'wurli': 8.1}.get(row['bank'], 8.1 if row['bank'] in ORCH else 6.1)
    assert row['duration'] <= limit, file
    assert len(row['sourceSha256']) == 64, file
    signature = (row['bank'], row['key'], row['layer'], row['rr'])
    assert signature not in seen, signature
    seen.add(signature)
    entry = {k: row[k] for k in ['key', 'layer', 'rr', 'file', 'off', 'gain','lo','hi','tune'] if k in row}
    assert entry in manifest[row['bank']]['samples'], file
assert sum(len(b['samples']) for b in manifest.values()) == len(seen) == 620 + sum(ORCH.values()) + sum(V39.values())
for key in range(21, 109, 3):
    for layer in range(4):
        assert ('salamander', key, layer, 0) in seen
for bank, definition in manifest.items():
    keys = sorted(set(e['key'] for e in definition['samples']))
    if definition['kind'] == 'drums': assert keys == list(range(16))
    for key in keys:
        entries = [s for s in definition['samples'] if s['key'] == key]
        layers = sorted(set(s['layer'] for s in entries))
        if definition['kind'] == 'drums': assert layers == list(range(len(layers)))
        for layer in layers:
            variants = sorted(s['rr'] for s in entries if s['layer'] == layer)
            assert variants == list(range(len(variants)))
    assert len(definition['samples']) == {'salamander':120,'studio_drums':115,'wurli':47,'fashionbass':190,'percussion':72,'fsbs_guitar':76, **ORCH, **V39}[bank]
    if bank in ('wurli','fashionbass','fsbs_guitar', 'akora', *ORCH):
        for s in definition['samples']: assert s['lo'] <= s['key'] <= s['hi']
        ends = definition['velocityEnds']; assert ends == sorted(set(ends)) and ends[-1] == 1
for bank in manifest:
    # FreePats publie licence et notice en .txt : gardées telles quelles
    assert any((base / bank / f).is_file() for f in ('SOURCE-LICENSE', 'SOURCE-LICENSE.txt')), bank
    assert any((base / bank / f).is_file() for f in ('SOURCE-README.md', 'SOURCE-README.txt')), bank
total = 620 + sum(ORCH.values()) + sum(V39.values())
print(f'{total}/{total} samples: hashes, provenance, notes, layers, variants, offsets and licenses OK.')
