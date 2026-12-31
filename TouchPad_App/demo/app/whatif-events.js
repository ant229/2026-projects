// What happens when a coach clicks, picks or types on the coach menu and the Roster builder page.

import { changePlan, choose, followCoach, readPlan } from './planner.js';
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

export function listenForPlans(page, getStore, show) {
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
      if (location.hash === '#roster') show(); else location.hash = 'roster';
    },
    leave() { clearDesk(); followCoach(getStore(), 0); show(); focusOn('page'); },
    grad({ value }) { clearDesk(); choose(getStore(), { grad: Number(value) }); show(); },
    answer() { focusOn('answer', 'start'); },
    add({ id }) { add(id); },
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
    if (pickPlan === 'gender') { clearDesk(); choose(getStore(), { gender: target.value }); show(); } else if (pickPlan) change(pickPlan, { value: target.value });
    else if ('on' in target.dataset) change(target.checked ? 'add' : 'remove', { id: Number(id) });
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
    if (submitted.target.id !== 'add-recruit') return;
    submitted.preventDefault();
    const [first] = named(getStore(), readPlan(getStore()), desk.typed);
    if (first) add(first.id); else focusOn('recruit-name');
  });
}
