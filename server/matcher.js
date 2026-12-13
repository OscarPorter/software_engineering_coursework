// This file is the entry point of the conversation engine. It connects the three
// systems drawn on the team's Key Systems diagram:
//
//   knowledge.js     what Mondrian can speak of
//   understanding.js what the visitor is asking about
//   response.js      what Mondrian says, and what he suggests next
//
// `respond` decides a turn without changing the conversation. `applyTurn` then
// records it. Keeping the two apart makes every rule testable on its own.

import { loadContent } from "./conversation/knowledge.js";
import {
  applyTurn,
  clarificationTurn,
  composeTurn,
  fallbackTurn,
} from "./conversation/response.js";
import { chooseEntry, understand } from "./conversation/understanding.js";

/**
 * The content, read and checked once, when the server starts. The routes read
 * it too, to serve the conversation's shape to the page.
 *
 * @type {ReturnType<typeof loadContent>}
 */
export const content = loadContent();

/**
 * Decides what Mondrian says next.
 *
 * The visitor's words are weighed against each topic's keywords, unless they
 * chose a suggestion that already names its topic. The heaviest topic answers
 * with the next unused variant of one of its entries. When two topics weigh the
 * same, Mondrian asks which was meant. When no topic is heavy enough, he answers
 * in character and suggests other topics (requirement F4).
 *
 * @param {string | { text: unknown, intent?: unknown }} input - What the visitor
 * typed or chose, and the suggestion they chose, if any.
 * @param {object} session - The conversation so far. It is read, not changed.
 * @param {object} [loaded] - The content to use. Tests pass their own.
 * @returns {{ topic: string, entry: string, messages: string[], chips: object[], layout: string, sources: object[], variantIndex: number, match: { via: string, score: number } }}
 * The turn, in the shape sent to the client (plus the index of the variant used).
 */
export function respond(input, session, loaded = content) {
  const decision = understand(input, session, loaded);

  if (decision.kind === "ambiguous") {
    return clarificationTurn(decision.candidates, session, loaded);
  }
  if (decision.kind === "fallback") {
    return fallbackTurn(session, loaded, decision.score);
  }

  // A chosen suggestion may already name an entry. Otherwise one is picked.
  const entry = decision.entry ?? chooseEntry(decision.topic, decision.message, session).entry;
  return composeTurn(
    { topic: decision.topic, entry, via: decision.via, score: decision.score },
    session,
  );
}

export { applyTurn };
