// Asks Claude to read a question, using the key that only the server has.

import Anthropic from '@anthropic-ai/sdk';
import { checkAnswer, instructions, vocabulary } from '../app/claude.js';
import { clean } from '../app/filters.js';

export const MODEL = 'claude-haiku-5-5';
const TIME_LIMIT = 18_000; // the page gives up at 20 seconds

function parseReply(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    // The parser's own message can quote the reply, and so the question, which must stay out of logs and alerts.
    throw new Error('Claude did not answer with filters');
  }
}

/** The search already on the page, with anything that is not a real filter removed. */
export const currentSearch = (previous, facts) => (previous ? clean(previous, vocabulary(facts)) : null);

/** `facts` describes the data. Nothing the visitor sends reaches the instructions, only the question itself. */
export async function readWithClaude({ question, current, facts, apiKey, signal, client, model = MODEL, effort = 'low' }) {
  // No retries: the built-in rules answer sooner than a second attempt would.
  const claude = client ?? new Anthropic({ apiKey, timeout: TIME_LIMIT, maxRetries: 0 });
  const reply = await claude.beta.messages.create({
    model,
    max_tokens: 4000,
    output_config: { effort },
    // If a safety check wrongly declines a question, another Claude model answers it instead.
    // Haiku has no such stand-in.
    ...(!model.includes('haiku') && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
    system: [{ type: 'text', text: instructions(facts), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: JSON.stringify({ current_search: current, question }) }],
  }, { signal });
  if (reply.stop_reason !== 'end_turn') throw new Error(`Claude stopped early: ${reply.stop_reason}`);
  const text = reply.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
  // Only checked filters leave the server, so this cannot be used as a free way to chat with Claude.
  const answer = parseReply(text);
  return { ...checkAnswer(answer, vocabulary(facts)), newSearch: answer.new_search === true };
}
