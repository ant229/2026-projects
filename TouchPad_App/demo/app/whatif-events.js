// What happens when a coach clicks, picks or types on the coach menu and the What if page.

import { fullName } from './format.js';
import { changePlan, chooseGender, followCoach, onRoster, readPlan, toggleRoster } from './planner.js';
import { foundRecruits, named } from './pages/add-recruit.js';
import { headline } from './pages/whatif.js';

const $ = (id) => document.getElementById(id);

/** What the page remembers for this visit only: what was typed, which recruits show every event,
    and what is unfolded on a phone. */
export const desk = { typed: '', open: new Set(), long: new Set(), event: '' };

const clearDesk = () => { desk.typed = ''; desk.event = ''; desk.long.clear(); };

function focusOn(id, block) {
  $(id)?.focus({ preventScroll: true });
  if (block) $(id)?.scrollIntoView({ block });
}

export function listenForPlans(page, getStore, redraw) {
  /** Redraw without sending a long side menu back to its top. */
  const show = () => {
    const top = page.querySelector('.chosen')?.scrollTop;
    redraw();
    page.querySelector('.chosen')?.scrollTo(0, top ?? 0);
  };
  const change = (name, choice) => {
    changePlan(getStore(), name, choice);
    show();
    $('news').textContent = headline(readPlan(getStore()));
  };
  const add = (id) => {
    desk.typed = '';
    change('add', { id });
    // The first recruit brings the answer onto the page. After that, stay where the coach is working.
    if (readPlan(getStore()).plan.recruits.length === 1) focusOn('answer', 'start');
    else focusOn(`recruit-${id}`, 'nearest');
  };

  const clicks = {
    coach({ id }) {
      clearDesk();
      followCoach(getStore(), id);
      if (location.hash === '#whatif') show(); else location.hash = 'whatif';
    },
    leave() { clearDesk(); followCoach(getStore(), 0); show(); focusOn('page'); },
    roster({ id }) {
      const store = getStore();
      const swimmer = store.swimmerById.get(id);
      toggleRoster(store, id);
      show();
      $('news').textContent = `${fullName(swimmer)} is ${onRoster(store, swimmer) ? 'on' : 'off'} the potential roster`;
    },
    answer() { focusOn('answer', 'start'); },
    add({ id }) { add(id); },
    remove({ id }) { change('remove', { id }); focusOn($('answer') ? 'answer' : 'page'); },
    unpin({ id }) { change('unpin', { id }); focusOn(`recruit-${id}`); },
    all({ id }) { desk.open.add(id); show(); focusOn(`recruit-${id}`); },
    long({ name }) {
      const first = page.querySelectorAll(`.${name} tr.rest`)[0]?.rowIndex;
      desk.long.add(name);
      show();
      const row = page.querySelector(`.${name}`).rows[first];
      row.tabIndex = -1;
      row.focus({ preventScroll: true });
    },
    fold({ event }) { desk.event = desk.event === event ? '' : event; show(); focusOn(`fold-${event}`, 'nearest'); },
    restart() { change('restart'); },
    entry({ event, id }) {
      const picked = id || Number($(`enter-${event}`).value);
      if (picked) change('entry', { event, id: picked });
      focusOn(`enter-${event}`);
    },
  };

  page.addEventListener('click', ({ target }) => {
    const at = target.closest('[data-do]');
    if (at) clicks[at.dataset.do]({ ...at.dataset, id: Number(at.dataset.id) });
  });
  page.addEventListener('change', ({ target }) => {
    const { pickPlan, pin, leg, event, id } = target.dataset;
    if (pickPlan === 'gender') { clearDesk(); chooseGender(getStore(), target.value); show(); } else if (pickPlan) change(pickPlan, { value: target.value });
    else if (pin) change('pin', { event: pin, id: Number(id) });
    else if (leg) change('leg', { event, leg: Number(leg), value: target.value });
    else if ('mode' in target.dataset) change(target.value);
  });
  page.addEventListener('input', ({ target }) => {
    if (target.id !== 'recruit-name') return;
    desk.typed = target.value;
    $('found-recruits').innerHTML = foundRecruits(getStore(), readPlan(getStore()), desk.typed);
  });
  page.addEventListener('submit', (submitted) => {
    submitted.preventDefault();
    const [first] = named(getStore(), readPlan(getStore()), desk.typed);
    if (first) add(first.id); else focusOn('recruit-name');
  });
}
