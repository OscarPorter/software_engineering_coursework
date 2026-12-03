import { isTypoOf, normalise, singularForms, typoTolerance, wordsOf } from "./text.js";

/**
 * The Understanding system: it works out what the visitor is asking about.
 *
 * Three things can decide that, tried in order:
 *
 * 1. **A suggestion the visitor chose.** It names its topic and entry, so it is
 *    followed without any guessing.
 * 2. **The visitor's words.** Each topic's keywords are weighed, including those
 *    of its entries. A word that is a plural of a keyword, or a small misspelling
 *    of one, counts for half.
 * 3. **What went before.** "Tell me more" continues the topic being spoken about.
 *
 * If two topics weigh exactly the same, the decision is left to the visitor. If
 * nothing weighs enough, Mondrian says so in character.
 */

/** The lowest keyword weight a topic must reach before it answers. A weak word such as "why" cannot match alone. */
const MATCH_THRESHOLD = 1;

/**
 * The key under which a conversation remembers one entry of one topic.
 *
 * @param {string} topicId - The topic.
 * @param {string} entryId - The entry.
 * @returns {string} The key.
 */
export function visitKey(topicId, entryId) {
  return `${topicId}/${entryId}`;
}

/**
 * The topics a visitor has already heard something about.
 *
 * @param {{ visits?: Record<string, number> }} session - The conversation.
 * @returns {Set<string>} The topic IDs.
 */
export function topicsHeard(session) {
  const heard = new Set();
  for (const key of Object.keys(session.visits ?? {})) heard.add(key.split("/")[0]);
  return heard;
}

/**
 * Adds up the weights of the keywords that appear in the message.
 *
 * A keyword matches only as a whole word, so "hi" does not match "this".
 * A keyword of several words, such as "new york", matches as a phrase.
 *
 * @param {string} message - A message prepared by `normalise`.
 * @param {Record<string, number> | undefined} keywords - Each keyword with its weight.
 * @returns {number} The total weight of the keywords found.
 */
function scoreKeywords(message, keywords) {
  let score = 0;
  for (const [keyword, weight] of Object.entries(keywords ?? {})) {
    if (message.includes(` ${keyword} `)) score += weight;
  }
  return score;
}

/**
 * Rounds a score so that halves added in different orders compare equal.
 *
 * @param {number} value
 * @returns {number}
 */
const round = (value) => Math.round(value * 100) / 100;

/**
 * Weighs every topic against the message, heaviest first.
 *
 * @param {string} message - A message prepared by `normalise`.
 * @param {object} content - The loaded content.
 * @returns {{ topic: object, score: number }[]} The topics that reach the
 * threshold, heaviest first. Topics that weigh the same keep the order of the content.
 */
export function rankTopics(message, content) {
  /** @type {Map<string, number>} */
  const scores = new Map();

  /** @param {string} topicId @param {number} weight */
  const add = (topicId, weight) => scores.set(topicId, (scores.get(topicId) ?? 0) + weight);

  // Exact words and phrases, at full weight.
  for (const { topicId, phrase, weight } of content.keywords) {
    if (message.includes(` ${phrase} `)) add(topicId, weight);
  }

  // A plural, or a small misspelling, counts once for each topic: at half the
  // weight of the heaviest keyword it could stand for. (An exact word has
  // already been counted in full.)
  for (const word of wordsOf(message)) {
    if (typoTolerance(word) === 0 || content.keywordWords.has(word)) continue;

    /** @type {Map<string, number>} For each topic, the heaviest keyword this word could stand for. */
    const nearest = new Map();

    /** @param {string} keyword - A keyword the word could be a form of. */
    const consider = (keyword) => {
      for (const { topicId, weight } of content.keywordWords.get(keyword) ?? []) {
        nearest.set(topicId, Math.max(nearest.get(topicId) ?? 0, weight));
      }
    };

    for (const form of singularForms(word)) consider(form);
    for (const keyword of content.keywordWords.keys()) {
      if (isTypoOf(word, keyword)) consider(keyword);
    }

    for (const [topicId, weight] of nearest) add(topicId, weight / 2);
  }

  return (
    [...scores.entries()]
      .filter(([, score]) => score >= MATCH_THRESHOLD)
      // Heaviest first. Topics that weigh the same keep the order in which they
      // were weighed, which follows the content.
      .sort(([, left], [, right]) => round(right) - round(left))
      .map(([id, score]) => ({ topic: content.topics.get(id), score: round(score) }))
  );
}

/**
 * Whether the message only asks Mondrian to go on with what he was saying.
 *
 * It does if it is one of the phrases in the content, or if every word in it is
 * either a word that asks for more ("more", "why", "next") or a filler ("tell",
 * "me", "please"), with at least one of the former.
 *
 * @param {string} message - A message prepared by `normalise`.
 * @param {object} content - The loaded content.
 * @returns {boolean}
 */
export function isContinuation(message, content) {
  const { phrases = [], words = [], fillers = [] } = content.persona.continuation ?? {};
  if (phrases.includes(message.trim())) return true;

  const allowed = new Set([...words, ...fillers]);
  const tokens = wordsOf(message);

  return (
    tokens.length > 0 &&
    tokens.some((token) => words.includes(token)) &&
    tokens.every((token) => allowed.has(token))
  );
}

/**
 * Whether an entry may be said yet. An entry can wait for other topics to have
 * been heard first (its `requires` list).
 *
 * @param {object} entry - The entry.
 * @param {Set<string>} heard - The topics the visitor has already heard.
 * @returns {boolean}
 */
function isEligible(entry, heard) {
  return (entry.requires ?? []).every((required) => heard.has(required));
}

/**
 * Follows a suggestion the visitor chose, if it still leads somewhere.
 *
 * @param {unknown} intent - What the suggestion named.
 * @param {object} session - The conversation.
 * @param {object} content - The loaded content.
 * @returns {object | null} The decision, or `null` if the words must decide.
 */
function followIntent(intent, session, content) {
  if (typeof intent !== "object" || intent === null || Array.isArray(intent)) return null;

  if (intent.continue === true) {
    const topic = content.topics.get(session.lastTopic);
    return topic ? { kind: "entry", topic, via: "context", score: 0 } : null;
  }

  if (typeof intent.topic !== "string") return null;

  const topic = content.topics.get(intent.topic);
  // A suggestion that no longer matches the content is ignored: the words decide.
  if (topic === undefined) return null;

  const named =
    typeof intent.entry === "string"
      ? topic.entries.find((candidate) => candidate.id === intent.entry)
      : undefined;
  // An entry that waits for other topics is not jumped to. One is chosen instead.
  const entry = named && isEligible(named, topicsHeard(session)) ? named : undefined;

  return { kind: "entry", topic, entry, via: "intent", score: 0 };
}

/**
 * Works out what the visitor is asking about.
 *
 * @param {string | { text: unknown, intent?: unknown }} input - What the visitor
 * sent, and the suggestion they chose, if any.
 * @param {object} session - The conversation so far.
 * @param {object} content - The loaded content.
 * @returns {{ kind: "entry", topic: object, entry?: object, via: string, score: number, message: string }
 * | { kind: "ambiguous", candidates: object[], score: number, message: string }
 * | { kind: "fallback", score: number, message: string }} The decision.
 */
export function understand(input, session, content) {
  const isObject = typeof input === "object" && input !== null;
  const text = isObject ? (input.text ?? input.message) : input;
  const message = normalise(text);

  const directed = followIntent(isObject ? input.intent : undefined, session, content);
  if (directed) return { ...directed, message };

  const [best, second] = rankTopics(message, content);

  if (best && second && best.score === second.score) {
    return {
      kind: "ambiguous",
      candidates: [best.topic, second.topic],
      score: best.score,
      message,
    };
  }
  if (best) {
    return { kind: "entry", topic: best.topic, via: "keywords", score: best.score, message };
  }

  const lastTopic = content.topics.get(session.lastTopic);
  if (lastTopic && isContinuation(message, content)) {
    return { kind: "entry", topic: lastTopic, via: "context", score: 0, message };
  }

  return { kind: "fallback", score: 0, message };
}

/**
 * Chooses what to say within a topic.
 *
 * 1. An entry that the message asks about by one of its own keywords.
 * 2. Otherwise the first entry the visitor has not heard yet.
 * 3. If everything has been heard, the entry after the last one that was said,
 *    going round.
 *
 * An entry that requires other topics to have been heard first is skipped until
 * they have been.
 *
 * @param {object} topic - The topic.
 * @param {string} message - A message prepared by `normalise`.
 * @param {object} session - The conversation so far.
 * @returns {{ entry: object, reason: "keywords" | "unheard" | "round" }} The entry, and why.
 */
export function chooseEntry(topic, message, session) {
  const heard = topicsHeard(session);
  let eligible = topic.entries.filter((entry) => isEligible(entry, heard));
  // If every entry is waiting, waiting is not a reason to say nothing.
  if (eligible.length === 0) eligible = topic.entries;

  let chosen = null;
  for (const entry of eligible) {
    const score = scoreKeywords(message, entry.keywords);
    if (score > 0 && (chosen === null || score > chosen.score)) chosen = { entry, score };
  }
  if (chosen) return { entry: chosen.entry, reason: "keywords" };

  const unheard = eligible.find(
    (entry) => !((session.visits ?? {})[visitKey(topic.id, entry.id)] > 0),
  );
  if (unheard) return { entry: unheard, reason: "unheard" };

  const lastPosition =
    session.lastTopic === topic.id
      ? eligible.findIndex((entry) => entry.id === session.lastEntry)
      : -1;
  return { entry: eligible[(lastPosition + 1) % eligible.length], reason: "round" };
}
