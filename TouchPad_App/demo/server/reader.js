// Asks Claude to read a question, using the key that only the server has.

import Anthropic from '@anthropic-ai/sdk';
import { checkAnswer, instructions, vocabulary } from '../app/claude.js';
import { clean } from '../app/filters.js';

const MODEL = 'claude-opus-5-6';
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

/** `facts` describes the data. Nothing the visitor sends reaches the instructions, only the question itself. */
export async function readWithClaude({ question, previous, facts, apiKey, signal, client }) {
  const store = vocabulary(facts);
  // No retries: the built-in rules answer sooner than a second attempt would.
  const claude = client ?? new Anthropic({ apiKey, timeout: TIME_LIMIT, maxRetries: 0 });
  const reply = await claude.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'low' },
    // If a safety check wrongly declines a question, another Claude model answers it instead.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: [{ type: 'text', text: instructions(facts), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: JSON.stringify({ current_search: previous ? clean(previous, store) : null, question }) }],
  }, { signal });
  if (reply.stop_reason !== 'end_turn') throw new Error(`Claude stopped early: ${reply.stop_reason}`);
  const text = reply.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
  // Only checked filters leave the server, so this cannot be used as a free way to chat with Claude.
  return checkAnswer(parseReply(text), store);
}
