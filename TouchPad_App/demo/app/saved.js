// The shortlist and recent questions, kept in this browser only.

function load(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch { return []; } // blocked storage or a damaged entry: start empty
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private browsing: keep it for this visit */ }
}

export const shortlist = new Set(load('touchpad-shortlist'));
export function toggleStar(id) {
  if (!shortlist.delete(id)) shortlist.add(id);
  save('touchpad-shortlist', [...shortlist]);
}

export const recent = load('touchpad-recent').filter((q) => typeof q === 'string');
export function remember(question) {
  const at = recent.indexOf(question);
  if (at >= 0) recent.splice(at, 1);
  recent.unshift(question);
  recent.length = Math.min(recent.length, 4);
  save('touchpad-recent', recent);
}
