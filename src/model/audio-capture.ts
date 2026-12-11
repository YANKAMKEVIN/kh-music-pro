/**
 * Capture audio après coup (V39) : tant que l'entrée audio est ouverte (micro, carte son), ses dernières secondes restent en
 * mémoire, même sans enregistrer. « Capturer » en fait un clip audio : la dernière phrase jouée ou chantée, c'est-à-dire ce
 * qui suit le dernier silence de plus de 3 s, avec un peu d'avance et de traîne pour ne couper ni l'attaque ni la fin.
 * Jouée pendant la lecture, la phrase garde sa place dans le morceau ; jouée à l'arrêt, elle part de la tête de lecture.
 */

/** Réglages : mémoire (s), silence qui sépare deux phrases (s), seuil de son (efficace, 0..1, ≈ −50 dB), avance et traîne (s). */
export const AUDIO_CAPTURE = { keep: 60, gap: 3, thr: 0.003, pre: 0.25, post: 0.5 };

/** Un bloc reçu de l'entrée : instant (en échantillons du contexte audio), canaux, pas du morceau entendu à cet instant, son ou silence. */
interface Block { f: number; ch: Float32Array[]; step: number | null; loud: boolean }
export interface AudioPhrase {
  /** Canaux de la phrase, avance et traîne comprises. */
  ch: Float32Array[];
  /** Pas du morceau au premier échantillon (null si une partie a été jouée à l'arrêt). */
  step: number | null;
  /** Fréquence d'échantillonnage, durée (s), et instant du dernier son (s, horloge du contexte audio). */
  sr: number; dur: number; lastLoud: number;
  /** Début de la phrase (s, horloge du contexte audio). */
  t0: number;
}

export class AudioRing {
  private blocks: Block[] = [];
  private frames = 0;
  /** Instant du dernier son entendu (en échantillons), -1 si aucun. */
  lastLoud = -1;
  constructor(readonly sr: number, readonly opt = AUDIO_CAPTURE) {}

  /** Ajoute un bloc de l'entrée ; oublie ce qui dépasse la mémoire. */
  push(f: number, ch: Float32Array[], step: number | null) {
    const n = ch[0]?.length ?? 0; if (!n) return;
    let sq = 0; for (const c of ch) for (let i = 0; i < n; i++) sq += c[i] * c[i];
    const loud = Math.sqrt(sq / (n * ch.length)) > this.opt.thr;
    this.blocks.push({ f, ch, step, loud }); this.frames += n;
    if (loud) this.lastLoud = f + n;
    const max = this.opt.keep * this.sr;
    while (this.blocks.length > 1 && this.frames - this.blocks[0].ch[0].length >= max) this.frames -= this.blocks.shift()!.ch[0].length;
  }
  clear() { this.blocks = []; this.frames = 0; this.lastLoud = -1; }
  /** Secondes gardées en mémoire. */
  get seconds() { return this.frames / this.sr; }

  /** Dernière phrase (null s'il n'y a eu que du silence). */
  phrase(): AudioPhrase | null {
    const b = this.blocks, sr = this.sr, gap = this.opt.gap * sr;
    let last = -1; for (let i = b.length - 1; i >= 0; i--) if (b[i].loud) { last = i; break; }
    if (last < 0) return null;
    // On remonte tant que le silence entre deux sons ne dépasse pas l'écart choisi.
    let first = last, prevStart = b[last].f;
    for (let i = last - 1; i >= 0; i--) {
      if (!b[i].loud) continue;
      if (prevStart - (b[i].f + b[i].ch[0].length) > gap) break;
      first = i; prevStart = b[i].f;
    }
    const from = b[first].f - this.opt.pre * sr, to = b[last].f + b[last].ch[0].length + this.opt.post * sr;
    const used = b.filter(x => x.f + x.ch[0].length > from && x.f < to);
    const start = Math.max(from, used[0].f), end = Math.min(to, used[used.length - 1].f + used[used.length - 1].ch[0].length);
    const nch = Math.min(2, Math.max(...used.map(x => x.ch.length))), len = Math.max(1, Math.round(end - start));
    const ch = Array.from({ length: nch }, () => new Float32Array(len));
    for (const x of used) for (let c = 0; c < nch; c++) {
      const src = x.ch[c] ?? x.ch[0], o = Math.round(x.f - start);
      const a = Math.max(0, -o), z = Math.min(src.length, len - o);
      if (z > a) ch[c].set(src.subarray(a, z), o + a);
    }
    // Place dans le morceau : le pas entendu au premier bloc (le début de la phrase tombe dans ce bloc, à moins de 3 ms).
    const placed = used.every(x => x.step !== null);
    const step = placed ? used[0].step : null;
    return { ch, step, sr, dur: len / sr, lastLoud: this.lastLoud / sr, t0: start / sr };
  }
}
