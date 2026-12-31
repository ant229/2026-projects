/** Dice that roll the same way every time for the same seed, so a failure can be repeated. */
export function random(seed) {
  let state = seed;
  const number = () => { // mulberry32
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { number, pick: (list) => list[Math.floor(number() * list.length)], chance: (odds) => number() < odds };
}
