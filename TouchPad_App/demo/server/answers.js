// Keeps Claude's answers for a while, so a question it has already read costs nothing.
// They sit in Vercel's Runtime Cache, which every server in a region shares. Elsewhere they sit in memory.

import { createHmac } from 'node:crypto';
import { getCache } from '@vercel/functions';

const MONTH = 30 * 24 * 60 * 60; // seconds

/** Spaces, capitals and closing punctuation change nothing. Short words keep their capitals: "IN" is Indiana. */
const plain = (question) => question.replace(/\s+/g, ' ').replace(/[ .?!]+$/, '').replace(/[a-z]{3,}/gi, (word) => word.toLowerCase());

/**
 * Finds and saves answers to one question. `reader` is everything else that shapes an answer: the model and
 * its instructions. The keys are scrambled with `secret`, so the saved answers do not show what was asked.
 */
export function savedAnswers({ question, current, reader, secret }) {
  const cache = getCache({ namespace: 'touchpad-answers' });
  const key = (search) => createHmac('sha256', secret).update(JSON.stringify([reader, plain(question), search])).digest('hex');
  const exact = key(current);
  const alone = key('any search');
  return {
    async find() {
      try {
        return await cache.get(exact) ?? await cache.get(alone) ?? null;
      } catch (error) {
        console.error('A saved answer could not be looked up, so Claude reads the question.', error);
        return null;
      }
    },
    /** `newSearch` means the answer did not depend on the search already on the page. */
    async save(answer, newSearch) {
      // Text in the current search could be written to mislead Claude, and this answer would reach other visitors.
      const typed = current && (current.name || current.team || current.similarTo);
      try {
        await cache.set(newSearch && current && !typed ? alone : exact, answer, { ttl: MONTH, name: 'answer' });
      } catch (error) {
        console.error("Claude's answer could not be saved.", error);
      }
    },
  };
}
