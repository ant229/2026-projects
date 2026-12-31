import { access, findAccount, watchAccount } from './account.js';
import { listenForAccounts, openInvitation, takeInvitation } from './account-events.js';
import { artifactReader, askClaude, ReaderProblem, serverReader } from './claude.js';
import { loadStore, lineOf } from './data.js';
import { chips, clean } from './filters.js';
import { eventName, fullName, html } from './format.js';
import { readQuestion } from './reader.js';
import { coachName, followCoach, readPlan, starPlanned, toggleStar } from './planner.js';
import { account, coachTeam, keptAccount, remember, rereadSaved, shortlist } from './saved.js';
import { desk, listenForPlans } from './whatif-events.js';
import { browsePage, drawGrades, eventPage, meetPage, teamPage } from './pages/browse.js';
import { coachPage, joinPage, unsavedLine } from './pages/coach.js';
import { comparePage, drawVersus, programPage, shortlistPage, shortlistText } from './pages/program.js';
import { askPanel, EXAMPLES, missingPage, resultsPage } from './pages/search.js';
import { drawProgress, swimmerPage } from './pages/swimmer.js';
import { whatifPage } from './pages/whatif.js';

takeInvitation(); // first, so the code in the address is gone before anything else can keep it

const $ = (id) => document.getElementById(id);
const page = $('page');
const box = $('question');

let store;
let waiting = null; // a question asked before the data arrived
let view = {}; // the choices made on the current page, such as which event is selected
const views = new Map(); // so Back returns to a page as it was left
const ask = { question: EXAMPLES[0], filters: null, unread: [], corrected: [], readBy: 'rules', reading: false, canRetry: false, shown: null, turn: 0 };

// ---------- asking ----------

let samplePromise = null;
/** The page runs both as a Claude artifact and on its own website, and each reaches Claude its own way. */
async function getReader() {
  if (!globalThis.claude?.use) return serverReader;
  samplePromise ??= Promise.resolve(globalThis.claude.use('sample')).catch(() => null);
  // The host can take a minute to say Claude is unavailable, so do not wait that long.
  const sample = await Promise.race([samplePromise, new Promise((done) => { setTimeout(done, 4000, null); })]);
  return sample && artifactReader(sample);
}

async function askQuestion(question, { save = true } = {}) {
  const words = question.trim().slice(0, 300);
  if (!words) { box.focus(); return; }
  if (!store) {
    waiting = words;
    if ($('queued')) $('queued').textContent = 'Your search will run as soon as the data is here.';
    else load();
    return;
  }
  // Pressing Search again must not pay for the same question twice.
  if (words === ask.question && (ask.reading || (ask.answer && ask.filters === ask.answer))) { showSearch(); return; }
  const turn = ++ask.turn;
  ask.stop?.();
  const previous = ask.filters;
  const read = readQuestion(words, store, previous);
  if (save) remember(words);
  if (read.open) {
    if (ask.reading) ask.skip(); // settle the question being read, or Search would wait on it forever
    location.hash = read.open;
    return;
  }
  Object.assign(ask, { question: words, corrected: read.corrected, shown: null, reading: false, canRetry: false, answer: null });
  box.value = words;
  const useRules = (readBy) => Object.assign(ask, { filters: clean(read.filters, store), unread: read.unread, readBy, reading: false });

  if (!read.unread.length) useRules('rules');
  else {
    const controller = new AbortController();
    Object.assign(ask, {
      reading: true, unread: read.unread, stop: () => controller.abort(),
      skip: () => { ask.turn += 1; ask.stop(); useRules('fallback'); show(); },
      retry: () => { ask.filters = previous; askQuestion(words); },
    });
    showSearch();
    let answer = null;
    let failed = false;
    try {
      const reader = await getReader();
      if (reader) answer = await askClaude(reader, words, store, previous, { signal: controller.signal });
    } catch (error) {
      if (turn !== ask.turn) return;
      failed = true;
      ask.problem = error instanceof ReaderProblem ? error.message : 'Claude did not answer.';
      console.warn('Claude could not read the question, so the built-in reader was used.', error?.code ?? error?.message);
    }
    if (turn !== ask.turn) return; // a newer question replaced this one
    if (answer) Object.assign(ask, { ...answer, answer: answer.filters, readBy: 'claude', reading: false });
    else Object.assign(useRules('fallback'), { canRetry: failed });
    if (route().search) show(); // someone who moved to another page while waiting stays there
    return;
  }
  showSearch();
}

function showSearch() {
  if (location.hash && location.hash !== '#search') location.hash = 'search';
  else show();
}

// ---------- pages ----------

function route() {
  const name = location.hash.slice(1) || 'search';
  const [kind, ...rest] = name.split('-');
  const id = Number(rest[0]);
  if (kind === 'swimmer' && store.swimmerById.has(id)) {
    const s = store.swimmerById.get(id);
    return { title: fullName(s), body: () => swimmerPage(store, s, view), draw: () => drawProgress(store, $('progress'), lineOf(store, s, view.event)) };
  }
  if (kind === 'team' && store.teamById.has(id)) return { title: store.teamById.get(id).name, body: () => teamPage(store, store.teamById.get(id), view) };
  if (kind === 'meet' && store.meetById.has(id)) return { title: store.meetById.get(id).name, body: () => meetPage(store, store.meetById.get(id), view) };
  if (kind === 'event') {
    const event = store.events.find((e) => name.startsWith(`event-${e.toLowerCase()}-`));
    const gender = name.endsWith('-m') ? 'M' : 'F';
    if (event) return { title: eventName(event), nav: 'browse', event, gender, body: () => eventPage(store, event, gender, view), draw: () => drawGrades(store, $('grades'), event, gender) };
  }
  if (kind === 'compare') {
    const swimmers = rest.slice(0, 3).map((x) => store.swimmerById.get(Number(x))).filter(Boolean);
    if (swimmers.length > 1) return { title: 'Compare', nav: 'shortlist', body: () => comparePage(store, swimmers, view), draw: () => view.event && drawVersus(store, $('versus'), swimmers, view.event) };
  }
  if (kind === 'browse') return { title: 'Browse', nav: 'browse', body: () => browsePage(store, view) };
  if (kind === 'program') return { title: 'My program', nav: 'program', body: () => programPage(store, view) };
  const builder = kind === 'roster' || kind === 'whatif'; // its name until December 2026, so old links still work
  if (kind === 'coach' || (builder && !coachTeam)) return { title: 'Coaches', body: () => coachPage(store, access) };
  if (kind === 'join') return { title: 'Set your password', body: () => joinPage(store, access.invitation) };
  if (builder) return { title: 'Roster builder', nav: 'roster', body: () => whatifPage(store, readPlan(store), desk) };
  if (kind === 'shortlist') return { title: 'Potential recruits', nav: 'shortlist', body: () => shortlistPage(store, [...shortlist], view) };
  if (['swimmer', 'team', 'meet', 'event', 'compare'].includes(kind)) return { title: 'Not found', body: () => missingPage(kind) };
  return { title: 'Touchpad', nav: 'search', search: true, body: () => resultsPage(store, ask) };
}

let current = null;
function show() {
  const hash = location.hash || '#search';
  const moved = hash !== current;
  if (moved) {
    view = views.get(hash) ?? {};
    views.set(hash, view);
  }
  const at = route();
  const focused = document.activeElement?.id;
  const menuTop = page.querySelector('.chosen')?.scrollTop ?? 0; // a long side menu stays where it was
  page.innerHTML = at.search ? at.body() : html`<div class="band page">${at.body()}</div>`;
  page.querySelector('.chosen')?.scrollTo(0, menuTop);
  $('ideas').innerHTML = askPanel(ask);
  document.body.dataset.page = at.search ? 'search' : 'inner';
  $('starred').textContent = shortlist.size || '';
  $('roster-link').hidden = !coachTeam;
  $('coach-link').textContent = coachTeam ? coachName(store) : access.available ? 'Sign in' : 'Pick a coach';
  showUnsaved();
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === `#${at.nav}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = at.search ? 'Touchpad recruiting search' : `${at.title}, Touchpad`;
  at.draw?.();
  if (moved && current !== null) {
    scrollTo(0, 0);
    page.focus({ preventScroll: true });
  } else if (focused && focused !== 'page') $(focused)?.focus({ preventScroll: true });
  current = hash;
}

function showUnsaved() {
  const line = unsavedLine(access);
  $('unsaved').hidden = !line;
  if ($('unsaved').innerHTML !== line) $('unsaved').innerHTML = line; // rewriting it would read it aloud again
}

/** Someone signed in or out, so every page now belongs to someone else. */
function showCoach() {
  followCoach(store);
  show();
}

// ---------- clicks and choices ----------

function onClick(event) {
  const at = event.target.closest('[data-ask],[data-chip],[data-star],[data-set],[data-more],[data-skip],[data-retry],#reload,#copy-shortlist');
  if (!at) return;
  // The first click of a double click redraws the page, so the second would land on something else.
  if (event.detail > 1 && ('ask' in at.dataset || 'skip' in at.dataset || 'retry' in at.dataset)) { event.preventDefault(); return; }
  if (at.id === 'reload') { load(); return; }
  if ('skip' in at.dataset) { ask.skip(); return; }
  if ('retry' in at.dataset) { ask.retry(); return; }
  const { ask: question, chip, star, set, value, more, scroll } = at.dataset;
  if (question) { event.preventDefault(); ask.filters = null; askQuestion(question); } else if (chip) {
    ask.filters = chips(ask.filters, store)[chip].without;
    // The warnings were about the question as typed, which this search no longer is.
    Object.assign(ask, { unread: [], corrected: [], shown: null });
    show();
  } else if (star) {
    toggleStar(Number(star));
    show();
    (document.querySelector(`[data-star="${star}"]`) ?? page).focus({ preventScroll: true });
    $('news').textContent = `${fullName(store.swimmerById.get(Number(star)))} ${shortlist.has(Number(star)) ? 'added to' : 'removed from'} potential recruits`;
  } else if (more) { ask.shown = Number(more); show(); } else if (set) {
    view[set] = set === 'swim' ? Number(value) : value;
    if (set === 'event') delete view.swim;
    show();
    $(scroll ?? (set === 'event' ? 'progress' : ''))?.scrollIntoView({ block: scroll ? 'start' : 'center' });
  } else copyShortlist(at);
}
async function copyShortlist(button) {
  try {
    await navigator.clipboard.writeText(shortlistText(store, [...shortlist]));
    button.textContent = 'Copied. Paste it into a spreadsheet';
  } catch {
    button.textContent = 'Your browser blocked copying';
  }
}
function onChange({ target }) {
  if ('sort' in target.dataset) {
    ask.filters = { ...ask.filters, sort: target.value };
    show();
  } else if (target.dataset.view) {
    view[target.dataset.view] = target.value;
    if (target.dataset.view === 'event') delete view.swim;
    show();
  } else if (target.dataset.go) {
    location.hash = `event-${$('event-pick').value.toLowerCase()}-${$('event-gender').value.toLowerCase()}`;
  } else if (target.dataset.pick) {
    const picked = new Set((view.picked ?? '').split('-').filter(Boolean));
    if (target.checked) picked.add(target.dataset.pick); else picked.delete(target.dataset.pick);
    view.picked = [...picked].join('-');
    show();
  }
}

// ---------- start ----------

const loading = page.innerHTML;
let kept = null;

async function load() {
  page.innerHTML = loading;
  try {
    store = await loadStore((bytes, total) => {
      const mb = (n) => (n / 1e6).toFixed(1);
      $('loaded').textContent = `Loading sample meets: ${mb(bytes)}${total ? ` of ${mb(total)}` : ''} MB`;
    });
  } catch (error) {
    page.innerHTML = html`<section class="band" role="alert"><h2>The sample data did not load</h2>
      <p class="lead">${error.message.replace(/\.?$/, '.')} Check your connection. Your question is still in the box.</p>
      <p class="actions"><button class="button" id="reload">Load it again</button></p></section>`;
    // Every connection problem has its own message, so a TypeError is a fault in this code. app/report.js passes it on.
    if (error instanceof TypeError) reportError(error);
    return;
  }
  starPlanned(store);
  followCoach(store);
  if (kept?.filters) Object.assign(ask, kept, { filters: clean(kept.filters, store), reading: false });
  else {
    const first = readQuestion(ask.question, store);
    Object.assign(ask, { filters: clean(first.filters, store), unread: first.unread, corrected: first.corrected });
  }
  box.value ||= kept?.typed ?? ask.question; // keep anything typed while the data was loading
  show();
  findAccount(store, showCoach); // the page does not wait for it
  openInvitation(show);
  if (waiting) { ask.filters = null; askQuestion(waiting); waiting = null; }
}

// These work before the data arrives, so nothing the coach does early is lost.
$('ask').addEventListener('submit', (event) => { event.preventDefault(); askQuestion(box.value); });
box.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); askQuestion(box.value); }
});
document.addEventListener('click', onClick);
page.addEventListener('change', onChange);
listenForPlans(page, () => store, show);
listenForAccounts(page, () => store, showCoach);
watchAccount(showUnsaved);
addEventListener('hashchange', () => { if (store) show(); });
addEventListener('storage', ({ key }) => {
  if (key === 'touchpad-account') {
    // Another tab signed in or out. Starting again is the surest way to show nobody else's list.
    if (keptAccount()?.coach.id !== account?.coach.id) location.reload();
    else if (store) { rereadSaved(); show(); }
    return;
  }
  if (key !== 'touchpad-plans' && key !== 'touchpad-lists') return;
  rereadSaved();
  if (store) show();
});

const hot = globalThis.claude?.hot;
hot?.snapshot?.(() => ({ question: ask.question, filters: ask.filters, unread: ask.unread, corrected: ask.corrected, readBy: ask.readBy, typed: box.value }));
const start = (data) => { kept = data; load(); };
if (hot?.ready) hot.ready(start); else start(hot?.data ?? null);
