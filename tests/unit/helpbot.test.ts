// Assistant d'aide (V40) : la base est complète dans les trois langues, chaque question retrouve son sujet, et le panneau n'affiche que ce qui est permis.
import { describe, expect, it } from 'vitest';
import { STARTERS, ask, normalize, score, topicById } from '../../src/model/helpbot';
import { TOPICS } from '../../src/model/helpbot-kb';
import { safeHtml } from '../../src/ui/helpbot-safe';

const LANGS = ['fr', 'en', 'es'] as const;

describe('base de réponses', () => {
  it('chaque sujet a ses trois langues, sans texte vide', () => {
    expect(TOPICS.length).toBeGreaterThanOrEqual(30);
    for (const tp of TOPICS) for (const l of LANGS) {
      expect(tp.q[l].trim(), `${tp.id} question ${l}`).not.toBe('');
      expect(tp.a[l].trim().length, `${tp.id} réponse ${l}`).toBeGreaterThan(60);
    }
  });
  it('identifiants uniques, sujets liés et suggestions de départ existants', () => {
    const ids = TOPICS.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tp of TOPICS) for (const s of tp.see ?? []) expect(ids, `${tp.id} → ${s}`).toContain(s);
    for (const s of STARTERS) expect(topicById(s), s).toBeTruthy();
  });
  it('les réponses ne contiennent que <b>, <i>, <kbd> et des liens https', () => {
    for (const tp of TOPICS) for (const l of LANGS) {
      for (const m of tp.a[l].matchAll(/<\/?([a-z0-9]+)/gi)) expect(['b', 'i', 'kbd', 'a'], `${tp.id} ${l} <${m[1]}>`).toContain(m[1].toLowerCase());
      for (const m of tp.a[l].matchAll(/href="([^"]*)"/g)) expect(m[1]).toMatch(/^https:\/\//);
    }
  });
  it('les trois langues citent les mêmes touches et les mêmes boutons de l’interface', () => {
    for (const tp of TOPICS) {
      const sig = (s: string) => (s.match(/<kbd>[^<]*<\/kbd>/g) ?? []).length;
      expect(sig(tp.a.en), `${tp.id} en`).toBe(sig(tp.a.fr));
      expect(sig(tp.a.es), `${tp.id} es`).toBe(sig(tp.a.fr));
    }
  });
});

describe('recherche', () => {
  it('chaque question de suggestion, dans chaque langue, retrouve son propre sujet', () => {
    for (const tp of TOPICS) for (const l of LANGS) {
      const a = ask(tp.q[l]);
      expect(a.topic?.id, `« ${tp.q[l]} » (${l})`).toBe(tp.id);
    }
  });
  it.each([
    ['comment enregistrer ma voix avec le micro ?', 'record'],
    ['mon enregistrement est en retard sur le morceau', 'latency'],
    ['how can i export an mp3', 'export'],
    ['je veux exporter en wav 24 bits', 'export'],
    ['como cambio el tempo', 'tempo'],
    ['comment mettre un sidechain sur la basse', 'sidechain'],
    ['mon clavier midi ne joue pas', 'midi'],
    ['j’ai perdu mon morceau après un plantage', 'save'],
    ['how do i add reverb', 'effects'],
    ['séparer la voix d’une chanson', 'stems'],
    ['est-ce que ça marche sur mon iphone', 'phone'],
    ['dónde están los atajos de teclado', 'keys'],
    ['comment faire un rythme de batterie', 'drums'],
    ['quel est le niveau en lufs pour spotify', 'mastering'],
    ['je veux signaler un bug', 'bug'],
    ['ça rame avec beaucoup de pistes', 'perf'],
    ['je n’entends rien', 'nosound'],
    ['comment brancher mon micro', 'micfix'],
    ['comment couper un clip en deux', 'clips'],
    ['comment supprimer une piste', 'tracks'],
    ['how to undo', 'undo'],
    ['je veux importer un mp3', 'import'],
    ['mon projet a disparu', 'save'],
    ['comment faire un fade out', 'audioclips'],
    ['le son sature', 'mastering'],
    ['combien ça coûte', 'privacy'],
    ['je veux mettre de la reverb sur ma voix', 'effects'],
    ['comment mettre un delay', 'effects'],
    ['comment exproter en mp3', 'export'],
    ['enregistrment de la voix', 'record'],
    ['how to zoom', 'zoom'],
    ['comment jouer avec le clavier', 'playkeys'],
    ['how do i send to a bus', 'buses'],
    ['comment mettre des triolets', 'grid'],
  ])('« %s » → %s', (q, id) => { expect(ask(q).topic?.id).toBe(id); });
  it('ignore accents, majuscules et ponctuation', () => {
    expect(normalize('  Écho ?! Réverb… ')).toBe('echo reverb');
    expect(ask('EXPORTER EN MP3 !!!').topic?.id).toBe('export');
  });
  it('avoue ne pas savoir plutôt que de répondre à côté', () => {
    expect(ask('quelle est la capitale de la Mongolie').kind).toBe('none');
    expect(ask('asdfgh qwerty').kind).toBe('none');
    expect(ask('').kind).toBe('none');
  });
  it('salue et remercie', () => {
    expect(ask('Bonjour').kind).toBe('hello');
    expect(ask('salut !').kind).toBe('hello');
    expect(ask('merci beaucoup').kind).toBe('thanks');
    expect(ask('thanks').kind).toBe('thanks');
  });
  it('propose des sujets voisins sans jamais répéter la réponse', () => {
    const a = ask('comment exporter ma musique de jeu vidéo en ogg');
    expect(a.topic).toBeTruthy();
    expect(a.more.length).toBeLessThanOrEqual(3);
    expect(a.more).not.toContain(a.topic);
  });
  it('une faute de frappe sur un mot long est pardonnée, pas sur un mot court', () => {
    expect(ask('exproter').topic?.id).toBe('export');
    expect(ask('comment').kind).toBe('none');
  });
  it('un mot de trois lettres ou moins doit être identique (« eq » n’attrape pas « equipe »)', () => {
    const mixer = topicById('mixer')!;
    expect(score(mixer, 'eq')).toBeGreaterThan(0);
    expect(score(mixer, 'une equipe sympa')).toBe(0);
  });
});

describe('affichage sûr', () => {
  it('retire les balises et attributs dangereux, garde le gras, les touches et les liens https', () => {
    const div = document.createElement('div');
    div.append(safeHtml('<b>ok</b> <kbd>R</kbd> <img src=x onerror="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)" onclick="x()">mal</a> <a href="https://exemple.fr" target="_blank" rel="noopener">bien</a>'));
    expect(div.querySelector('img,script')).toBeNull();
    expect(div.querySelector('b')?.textContent).toBe('ok');
    expect(div.querySelector('kbd')?.textContent).toBe('R');
    const links = [...div.querySelectorAll('a')];
    expect(links[0].getAttribute('href')).toBeNull();
    expect(links[0].getAttribute('onclick')).toBeNull();
    expect(links[1].getAttribute('href')).toBe('https://exemple.fr');
    expect(div.innerHTML).not.toContain('onerror');
  });
});
