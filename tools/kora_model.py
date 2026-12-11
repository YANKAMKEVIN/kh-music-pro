#!/usr/bin/env python3
"""Kora modélisée (V39) : cordes pincées et calebasse, calculées note par note puis livrées comme une banque enregistrée.

Aucun enregistrement libre de droits d'une kora jouée note par note n'a été trouvé (VCSL, VSCO, freesound, Wikimedia Commons,
recherches du 10/12/2026). Cette banque est donc un modèle physique, entièrement calculé ici (aucun son d'autrui) :

- corde : somme de partiels légèrement inharmoniques (corde de nylon), amplitude selon le point de pincement et la douceur du
  doigt (plus de brillance quand on joue fort), chaque partiel s'éteignant d'autant plus vite qu'il est aigu ;
- deux plans de vibration de la corde, accordés à moins d'un cent d'écart : le léger battement qui fait « vivre » la note ;
- attaque : un bref bruit de doigt (quelques millisecondes), plus présent quand on joue fort ;
- calebasse et peau de vache : un banc de résonances (mode d'air de la calebasse, modes de la peau sous le chevalet),
  appliqué par convolution ; une partie du son passe directement par le chevalet.

Les réglages de la caisse et de la pente du spectre ont été comparés à un enregistrement de kora placé dans le domaine public
(freesound n° 585284, « Kora.wav », nome_diva, CC0 ; il n'est pas livré, il sert seulement de repère) : moyenne du spectre
par tiers d'octave d'une minute de notes au hasard, à 2,7 dB près en moyenne de 1 à 8 kHz (docs/PASSATION.md, V39).

Déterministe : même graine, mêmes fichiers. Requiert Python 3 et numpy.
"""
import math
import sys
import wave
from pathlib import Path

import numpy as np

SR = 44100
# Cordes de la kora : de Fa1 grave (vers 87 Hz) à Do6 ; notes-pivots tous les trois demi-tons, comme les autres banques.
PIVOTS = list(range(41, 85, 3))
LAYERS = (0.35, 0.65, 1.0)          # nuances : doux, moyen, fort (force du pincement)
VELOCITY_ENDS = [0.45, 0.75, 1.0]
VARIANTS = 2                         # deux pincements différents par note et par nuance
# Calebasse et peau (fréquence en Hz, facteur de qualité, gain) : mode d'air (Helmholtz) puis modes de la peau.
BODY = [(108, 7, 0.55), (178, 10, 0.45), (228, 11, 0.45), (395, 9, 0.3), (460, 9, 0.32), (615, 8, 0.45), (750, 8, 0.38),
        (1020, 7, 0.4), (1450, 6, 0.3), (2300, 5, 0.25), (3400, 4, 0.2), (5200, 3, 0.12)]


def body_ir(seed):
    t = np.arange(int(SR * 0.45)) / SR
    rng = np.random.default_rng(seed)
    ir = np.zeros_like(t)
    for f, q, g in BODY:
        tau = q / (math.pi * f)              # temps de décroissance d'un résonateur de facteur Q
        ir += g * np.exp(-t / tau) * np.sin(2 * math.pi * f * t + rng.uniform(0, 0.3))
    return ir / np.sqrt((ir ** 2).sum())


def t60_fundamental(f0):
    """Durée de résonance de la fondamentale : longue dans le grave, plus courte dans l'aigu (cordes de nylon sur peau)."""
    return float(np.clip(8.5 * (87.0 / f0) ** 0.55, 2.2, 8.5))


def string(f0, force, beta, seed, dur):
    rng = np.random.default_rng(seed)
    t = np.arange(int(SR * dur)) / SR
    out = np.zeros_like(t)
    B = 1.2e-5                               # inharmonicité d'une corde de nylon
    soft = 1500 + 10000 * force ** 2         # doigt : plus on pince fort, plus le pincement est sec et brillant
    T0 = t60_fundamental(f0)
    n_max = int(min(70, 17000 / f0))
    for pol, (cents, amp, life) in enumerate([(0.0, 1.0, 1.0), (0.6 + 0.3 * rng.random(), 0.45, 0.75)]):
        ratio = 2 ** (cents / 1200)
        for n in range(1, n_max + 1):
            fn = n * f0 * ratio * math.sqrt(1 + B * n * n)
            if fn > 18000: break
            a = amp * abs(math.sin(n * math.pi * beta)) / n ** 0.9 * math.exp(-fn / soft)
            if a < 1e-5: continue
            t60 = T0 * life / (1 + (fn / 2600) ** 1.4)
            out += a * np.exp(-6.91 * t / t60) * np.sin(2 * math.pi * fn * t + rng.uniform(0, 2 * math.pi))
    # Attaque du doigt : montée en 1 à 3 ms (plus douce quand on joue doucement), puis petit bruit de frottement.
    rise = int(SR * (0.0032 - 0.0022 * force))
    out[:rise] *= np.linspace(0, 1, rise) ** 1.5
    noise = rng.standard_normal(int(SR * 0.012))
    noise = np.convolve(noise, np.ones(3) / 3, 'same') * np.exp(-np.arange(len(noise)) / (SR * 0.0025))
    out[:len(noise)] += noise * 0.05 * force * np.abs(out).max()
    return out


def note(midi, layer, variant):
    f0 = 440.0 * 2 ** ((midi - 69) / 12)
    force = LAYERS[layer]
    seed = midi * 100 + layer * 10 + variant
    dur = min(6.0, t60_fundamental(f0) * 0.75 + 0.5)
    beta = 0.19 + 0.035 * variant + 0.01 * (midi % 3)   # le doigt ne pince jamais exactement au même endroit
    s = string(f0, force, beta, seed, dur)
    body = np.convolve(s, body_ir(7 + variant))[:len(s)]
    y = 0.55 * s / (np.abs(s).max() + 1e-12) + 0.8 * body / (np.abs(body).max() + 1e-12)
    # Petite pente vers l'aigu de la peau (au-delà de 6,5 kHz) : filtre du premier ordre appliqué dans le domaine des fréquences.
    spec = np.fft.rfft(y); f = np.fft.rfftfreq(len(y), 1 / SR)
    y = np.fft.irfft(spec * (0.5 + 0.5 / (1 + 1j * f / 9000)), len(y))
    fade = int(SR * 0.15)
    y[-fade:] *= np.linspace(1, 0, fade)
    return (y / np.abs(y).max() * 0.7 * (0.45 + 0.55 * force)).astype(np.float32)


def write_wav(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(data, -1, 1) * 32767).astype('<i2')
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())


def rows():
    """[(pivot, nuance, variante, nom du fichier)] de toute la banque."""
    return [(m, l, v, f'kora_{m}_{l}_{v}.wav') for m in PIVOTS for l in range(len(LAYERS)) for v in range(VARIANTS)]


def render_one(folder, rel):
    """Calcule une note (WAV 16 bits, mono) dans `folder`."""
    m, l, v = (int(x) for x in rel[5:-4].split('_'))
    write_wav(Path(folder) / rel, note(m, l, v))


def render_all(folder):
    for m, l, v, rel in rows():
        if not (Path(folder) / rel).exists(): render_one(folder, rel)
    return rows()


if __name__ == '__main__':
    print(len(render_all(sys.argv[1] if len(sys.argv) > 1 else 'kora-model')), 'notes')
