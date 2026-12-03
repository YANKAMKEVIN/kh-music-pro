// Bibliothèque de boucles (V25) : chercher par sorte, genre et ambiance, écouter au tempo du morceau, poser dans le morceau.
import { engine } from '../audio/engine';
import { renderOffline } from '../audio/render';
import { t } from '../i18n';
import { S, commit } from '../store';
import { BAR, LOOP_GENRES, LOOP_KINDS, LOOP_MOODS, LOOPS, loopById, loopShift, loopTags, loopTrack, type LoopDef } from '../types';
import { h, toast } from './dom';

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const NOTE = ['do', 'do♯', 'ré', 'mi♭', 'mi', 'fa', 'fa♯', 'sol', 'la♭', 'la', 'si♭', 'si'];
const NOTE_EN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const keyName = (l: LoopDef) => l.key === undefined ? '' : (document.documentElement.lang === 'fr' ? NOTE : NOTE_EN)[l.key] + ' ' + t(l.minor ? 'loops.minor' : 'loops.major');

/** Pose la boucle dans le morceau : une nouvelle piste, le clip à la mesure de la tête de lecture, transposé si demandé. */
export function addLoop(id: string, transpose = true): boolean {
  const l = loopById(id); if (!l) return false;
  const p = S.project, kind = l.drums ? 'drums' : 'synth', n = p.tracks.filter(x => x.type === kind).length + 1;
  const start = Math.floor(Math.max(0, engine.pos) / BAR) * BAR, shift = transpose ? loopShift(l, p.key, p.scale) : 0;
  const tr = loopTrack(l, n, start, shift);
  tr.name = t('loop.' + id); tr.clips[0].name = t('loop.' + id);
  p.tracks.push(tr); S.selTrack = tr.id; S.selClip = tr.clips[0].id;
  commit(); toast(t('loops.added', t('loop.' + id)));
  return true;
}

let previewSrc: AudioBufferSourceNode | undefined, previewGain: GainNode | undefined;
export function stopLoopPreview() {
  const s = previewSrc, g = previewGain; previewSrc = undefined; previewGain = undefined;
  if (s && g) { const now = engine.ctx.currentTime; g.gain.setTargetAtTime(0, now, 0.01); try { s.stop(now + 0.06); } catch { /* déjà arrêté */ } }
}
/** Écoute en boucle au tempo du morceau (rendue à part : le morceau et le transport ne changent pas). */
export async function previewLoop(id: string, transpose = true): Promise<boolean> {
  stopLoopPreview();
  const l = loopById(id); if (!l) return false;
  const p = structuredClone(S.project);
  p.tracks = [loopTrack(l, 1, 0, transpose ? loopShift(l, p.key, p.scale) : 0)]; p.buses = []; p.tempos = []; p.markers = []; delete p.mstrip;
  let buf: AudioBuffer;
  try { buf = await renderOffline(p, false, { from: 0, to: l.bars * 16, tail: false }); } catch { return false; }
  await engine.ctx.resume();
  const s = engine.ctx.createBufferSource(), g = engine.ctx.createGain();
  s.buffer = buf; s.loop = true; g.gain.value = 0.8; s.connect(g).connect(engine.mix.master); s.start();
  previewSrc = s; previewGain = g;
  return true;
}

export function showLoops() {
  if (document.getElementById('loops')) return;
  const genres = new Set<string>(), moods = new Set<string>();
  let token = 0, transpose = true;
  const dlg = h('dialog', { id: 'loops', class: 'sound-browser loop-browser', 'aria-labelledby': 'loops-title' });
  const status = h('p', { class: 'sound-status', role: 'status', 'aria-live': 'polite' });
  const count = h('span', { class: 'sound-count', 'aria-live': 'polite' });
  const list = h('ul', { class: 'sound-list', 'aria-label': t('loops.results') });
  const query = h('input', { type: 'search', placeholder: t('loops.search'), 'aria-label': t('loops.search'), data: { role: 'loop-search' }, autocomplete: 'off' });
  const kind = h('select', { 'aria-label': t('loops.kind'), data: { role: 'loop-kind' } }, h('option', { value: '' }, t('loops.allKinds')), ...LOOP_KINDS.map(k => h('option', { value: k }, t('loopk.' + k))));
  const tr = h('button', { class: 'pill on', 'aria-pressed': 'true', title: t('loops.keyTip'), data: { act: 'loop-key' }, onclick: () => { transpose = !transpose; tr.classList.toggle('on', transpose); tr.setAttribute('aria-pressed', String(transpose)); stop(); render(); } }, '♮ ' + t('loops.key'));
  const chips = (all: readonly string[], set: Set<string>, prefix: string, label: string) => h('div', { class: 'sound-tags', role: 'group', 'aria-label': label }, ...all.map(v => {
    const b = h('button', { class: 'chip', 'aria-pressed': 'false', data: { tag: v }, onclick: () => { if (set.has(v)) set.delete(v); else set.add(v); b.classList.toggle('on', set.has(v)); b.setAttribute('aria-pressed', String(set.has(v))); stop(); render(); } }, t(prefix + v));
    return b;
  }));
  const stop = () => { token++; stopLoopPreview(); status.textContent = ''; list.querySelectorAll('.playing').forEach(e => e.classList.remove('playing')); };
  function render() {
    const words = normalize(query.value.trim()).split(/\s+/).filter(Boolean);
    const ids = LOOPS.filter(l => (!kind.value || l.kind === kind.value) && (!genres.size || l.genres.some(g => genres.has(g))) && (!moods.size || l.moods.some(m => moods.has(m)))
      && words.every(w => normalize([t('loop.' + l.id), ...loopTags(l).map(x => t((LOOP_KINDS as string[]).includes(x) ? 'loopk.' + x : (LOOP_GENRES as readonly string[]).includes(x) ? 'genre.' + x : 'mood.' + x))].join(' ')).includes(w)));
    count.textContent = t('loops.count', ids.length, LOOPS.length);
    list.replaceChildren();
    if (!ids.length) { list.append(h('li', { class: 'sound-empty' }, t('loops.empty'))); return; }
    for (const l of ids) {
      const name = t('loop.' + l.id), sh = transpose ? loopShift(l, S.project.key, S.project.scale) : 0;
      const info = [t('loopk.' + l.kind), l.genres.map(g => t('genre.' + g)).join(', '), t('loops.bars', l.bars), t('loops.bpm', l.bpm), keyName(l) + (sh ? ` → ${sh > 0 ? '+' : ''}${sh}` : '')].filter(Boolean).join(' · ');
      const play = h('button', { class: 'sound-icon', 'aria-label': t('loops.preview', name), title: t('loops.preview', name), data: { act: 'loop-preview' } }, '▶');
      play.onclick = async () => {
        if (play.classList.contains('playing')) { stop(); return; }
        stop(); const tk = token; status.textContent = t('sounds.loading'); play.setAttribute('aria-busy', 'true');
        const ok = await previewLoop(l.id, transpose); play.removeAttribute('aria-busy');
        if (tk !== token) { stopLoopPreview(); return; }
        status.textContent = ok ? t('loops.playing', name) : t('loops.failed', name);
        if (ok) { play.classList.add('playing'); play.textContent = '■'; }
      };
      const add = h('button', { class: 'sound-use', 'aria-label': t('loops.add', name), data: { act: 'loop-add', loop: l.id }, onclick: () => { stop(); if (addLoop(l.id, transpose)) dlg.close(); } },
        h('strong', {}, name), h('small', {}, info), h('span', { class: 'sound-rowtags' }, l.moods.map(m => t('mood.' + m)).join(' · ')));
      list.append(h('li', { class: 'sound-row loop-row', data: { loop: l.id } }, add, play));
    }
  }
  query.oninput = () => { stop(); render(); }; kind.onchange = () => { stop(); render(); };
  dlg.append(h('header', { class: 'sound-head' }, h('h2', { id: 'loops-title' }, t('loops.title')), h('button', { class: 'pill', data: { act: 'loop-close' }, onclick: () => dlg.close() }, t('sounds.close'))),
    h('div', { class: 'sound-filters' }, query, kind, tr),
    chips(LOOP_GENRES, genres, 'genre.', t('loops.genres')), chips(LOOP_MOODS, moods, 'mood.', t('loops.moods')),
    count, list,
    h('footer', { class: 'sound-footer' }, status, h('button', { class: 'pill', data: { act: 'loop-stop' }, onclick: stop }, '■ ' + t('sounds.stop'))));
  dlg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dlg.close(); } });
  dlg.addEventListener('close', () => { stop(); dlg.remove(); document.getElementById('bLoops')?.focus(); });
  document.body.append(dlg); render(); dlg.showModal(); query.focus();
}
