// Assistant d'aide (V40) : un panneau de discussion ouvert par le bouton 💬 de la barre du haut. Il répond aux questions sur
// les fonctions de l'application (moteur et réponses : src/model/helpbot*.ts), dans la langue de l'interface, sans réseau.
import { addTexts, lang, t } from '../i18n';
import { HelpAnswer, STARTERS, Topic, ask, topicById } from '../model/helpbot';
import { h } from './dom';
import { icon } from './icons';
import { safeHtml } from './helpbot-safe';
import { startTour } from './tour';
import { canShow, showTopic } from './helpbot-show';

addTexts({
  'bot.open': ['Assistant d’aide : posez une question sur KH Music Pro', 'Help assistant: ask a question about KH Music Pro', 'Asistente de ayuda: pregunta sobre KH Music Pro'],
  'bot.title': ['Assistant KH Music Pro', 'KH Music Pro assistant', 'Asistente KH Music Pro'],
  'bot.close': ['Fermer l’assistant', 'Close the assistant', 'Cerrar el asistente'],
  'bot.log': ['Conversation avec l’assistant', 'Conversation with the assistant', 'Conversación con el asistente'],
  'bot.field': ['Votre question', 'Your question', 'Tu pregunta'],
  'bot.placeholder': ['Posez votre question…', 'Ask your question…', 'Haz tu pregunta…'],
  'bot.send': ['Envoyer', 'Send', 'Enviar'],
  'bot.hello': ['Bonjour ! Je réponds aux questions sur KH Music Pro : enregistrer, mixer, exporter, jouer en direct… Que voulez-vous faire ?',
    'Hello! I answer questions about KH Music Pro: recording, mixing, exporting, playing live… What do you want to do?',
    '¡Hola! Respondo preguntas sobre KH Music Pro: grabar, mezclar, exportar, tocar en directo… ¿Qué quieres hacer?'],
  'bot.thanks': ['Avec plaisir ! Une autre question ?', 'You’re welcome! Any other question?', '¡Con gusto! ¿Otra pregunta?'],
  'bot.none': ['Je n’ai pas de réponse sûre à cela. Reformulez avec d’autres mots (par exemple « enregistrer », « exporter », « effets », « MIDI »), ou choisissez un sujet ci-dessous. Si c’est un bug ou une idée, demandez-moi comment le signaler.',
    'I don’t have a sure answer to that. Try other words (for example “record”, “export”, “effects”, “MIDI”), or pick a topic below. If it’s a bug or an idea, ask me how to report it.',
    'No tengo una respuesta segura a eso. Prueba con otras palabras (por ejemplo « grabar », « exportar », « efectos », « MIDI »), o elige un tema abajo. Si es un error o una idea, pregúntame cómo comunicarlo.'],
  'bot.see': ['Voir aussi', 'See also', 'Ver también'],
  'bot.tour': ['🧭 Lancer la visite guidée', '🧭 Start the guided tour', '🧭 Iniciar la visita guiada'],
  'bot.help': ['Ouvrir l’aide et les raccourcis', 'Open help and shortcuts', 'Abrir la ayuda y los atajos'],
  'bot.suggest': ['Proposer cette question au projet (ouvre GitHub, rien n’est envoyé sans votre clic)', 'Suggest this question to the project (opens GitHub, nothing is sent without your click)', 'Proponer esta pregunta al proyecto (abre GitHub, no se envía nada sin tu clic)'],
  'bot.clear': ['Effacer la conversation', 'Clear the conversation', 'Borrar la conversación'],
  'bot.you': ['Vous', 'You', 'Tú'],
  'bot.bot': ['Assistant', 'Assistant', 'Asistente'],
  'bot.local': ['Réponses calculées dans votre appareil : rien n’est envoyé.', 'Answers are worked out on your device: nothing is sent.', 'Respuestas calculadas en tu dispositivo: no se envía nada.'],
});

const ISSUES = 'https://github.com/YANKAMKEVIN/kh-music-pro/issues/new';
let root: HTMLElement | null = null;
let opener: HTMLElement | null = null;

const log = () => root!.querySelector<HTMLElement>('.bot-log')!;
const chips = () => root!.querySelector<HTMLElement>('.bot-chips')!;

function say(who: 'me' | 'bot', body: Node | string): HTMLElement {
  const name = h('b', { class: 'bot-who' }, t(who === 'me' ? 'bot.you' : 'bot.bot'));
  const msg = h('div', { class: 'bot-msg ' + (who === 'me' ? 'me' : 'ai') }, name, h('div', { class: 'bot-body' }, body));
  log().append(msg);
  log().scrollTop = log().scrollHeight;
  return msg;
}

function suggest(ids: string[], label?: string) {
  const l = lang();
  chips().replaceChildren(...(label ? [h('small', {}, label)] : []),
    ...ids.map(id => topicById(id)).filter((x): x is Topic => !!x).map(tp => h('button', { class: 'pill bot-chip', type: 'button', data: { topic: tp.id }, onclick: () => submit(tp.q[l], tp.id) }, tp.q[l])));
}

/** Pose la question puis la réponse ; `id` : sujet déjà connu (bouton de suggestion), sans passer par la recherche. */
export function submit(question: string, id?: string) {
  const q = question.trim();
  if (!q || !root) return;
  say('me', q);
  const forced = id ? topicById(id) : undefined;
  const ans: HelpAnswer = forced ? { kind: 'topic', topic: forced, more: (forced.see ?? []).map(topicById).filter((x): x is Topic => !!x) } : ask(q);
  reply(ans, q);
}

function reply(ans: HelpAnswer, question = '') {
  const l = lang();
  if (ans.kind === 'topic' && ans.topic) {
    const tp = ans.topic, body = h('div', {}, safeHtml(tp.a[l]));
    if (tp.act) {
      const go = tp.act === 'tour' ? startTour : () => (document.getElementById('help') as HTMLDialogElement).showModal();
      body.append(h('p', {}, h('button', { class: 'pill accent', type: 'button', data: { act: 'bot' + tp.act }, onclick: () => { close(false); setTimeout(go, 60); } }, t(tp.act === 'tour' ? 'bot.tour' : 'bot.help'))));
    }
    if (canShow(tp.id)) {
      const note = h('small', { class: 'bot-shown', role: 'status' });
      body.append(h('p', {}, h('button', { class: 'pill', type: 'button', data: { act: 'botshow' }, onclick: () => {
        // Sur téléphone le panneau couvre l'écran : on le replie avant de montrer.
        if (window.matchMedia('(max-width: 700px)').matches) close(false);
        note.textContent = showTopic(tp.id) ?? ''; } }, t('bot.show')), note));
    }
    say('bot', body).dataset.topic = tp.id;
    suggest(ans.more.map(m => m.id), ans.more.length ? t('bot.see') : undefined);
  } else {
    const body = h('div', {}, t(ans.kind === 'hello' ? 'bot.hello' : ans.kind === 'thanks' ? 'bot.thanks' : 'bot.none'));
    if (ans.kind === 'none' && question) {
      // Le texte ne quitte l'appareil que si la personne clique ce lien : il prépare une demande sur GitHub, qu'elle peut relire et modifier.
      const href = ISSUES + '?title=' + encodeURIComponent('Assistant d’aide : question sans réponse') + '&body=' + encodeURIComponent('Question posée à l’assistant :\n\n> ' + question.slice(0, 300) + '\n');
      body.append(h('p', {}, h('a', { class: 'bot-suggest', href, target: '_blank', rel: 'noopener' }, t('bot.suggest'))));
    }
    say('bot', body).dataset.topic = ans.kind;
    suggest(STARTERS);
  }
}

function build(): HTMLElement {
  const input = h('input', { type: 'text', class: 'bot-in', 'aria-label': t('bot.field'), placeholder: t('bot.placeholder'), autocomplete: 'off', enterKeyHint: 'send', maxLength: 300 });
  const form = h('form', { class: 'bot-form', onsubmit: (e: Event) => { e.preventDefault(); const v = input.value; input.value = ''; submit(v); } },
    input, h('button', { class: 'pill accent', type: 'submit' }, t('bot.send')));
  const panel = h('section', { id: 'bot', class: 'bot', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'botTitle', hidden: true },
    h('div', { class: 'bot-head' }, h('h2', { id: 'botTitle' }, icon('chat', 18), ' ' + t('bot.title')),
      h('button', { class: 'pill', type: 'button', data: { act: 'botclear' }, title: t('bot.clear'), 'aria-label': t('bot.clear'), onclick: () => start() }, '↺'),
      h('button', { class: 'pill', type: 'button', data: { act: 'botclose' }, title: t('bot.close'), 'aria-label': t('bot.close'), onclick: () => close(true) }, '✕')),
    h('div', { class: 'bot-log', role: 'log', 'aria-live': 'polite', 'aria-label': t('bot.log'), tabindex: '0' }),
    h('div', { class: 'bot-chips' }), form, h('small', { class: 'bot-note' }, t('bot.local')));
  // Les touches tapées dans le champ ne doivent pas jouer de notes ; Échap ferme l'assistant et rend le focus au bouton.
  panel.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(true); } });
  return panel;
}

/** (Re)commence la conversation. */
function start() {
  log().replaceChildren();
  say('bot', t('bot.hello'));
  suggest(STARTERS);
}

export const isOpen = () => !!root && !root.hidden;

export function open(from?: HTMLElement | null) {
  opener = from ?? (document.activeElement as HTMLElement | null);
  if (root && root.dataset.lang !== lang()) { root.remove(); root = null; }   // langue changée : le panneau est reconstruit
  if (!root) { root = build(); root.dataset.lang = lang(); document.body.append(root); start(); }
  root.hidden = false;
  document.getElementById('bBot')?.setAttribute('aria-expanded', 'true');
  root.querySelector<HTMLInputElement>('.bot-in')!.focus();
}

export function close(restoreFocus = true) {
  if (!root) return;
  root.hidden = true;
  document.getElementById('bBot')?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) (opener && document.contains(opener) ? opener : document.getElementById('bBot'))?.focus();
}

export const toggle = (from?: HTMLElement | null) => (isOpen() ? close(true) : open(from));
