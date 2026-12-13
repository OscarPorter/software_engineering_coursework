import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client.js";

/** The shortest time the "…" is shown before a line appears (requirement F10). */
const TYPING_MINIMUM_MS = 350;

/** Added per character, so that a longer line takes a little longer. */
const TYPING_PER_CHARACTER_MS = 4;

/** The longest the visitor waits for any one line, so that a reply shows within about a second (requirement N1). */
const TYPING_MAXIMUM_MS = 900;

/** Shown when the conversation cannot be opened. */
const OPENING_FAILED = "Mondrian could not be reached.";

/** Shown when a message does not get through. */
const MESSAGE_FAILED = "The line has gone quiet. Mondrian did not hear you.";

/** Shown when messages arrive faster than the server allows. */
const RATE_LIMITED =
  "You are asking faster than Mondrian can answer. Wait a moment, then try again.";

/** How the conversation stands. */
export const Status = Object.freeze({
  /** The opening reply is on its way. */
  OPENING: "opening",
  /** Waiting for the visitor. */
  READY: "ready",
  /** A message has been sent and its reply is arriving. */
  SENDING: "sending",
  /** Something did not get through. */
  FAILED: "failed",
});

/**
 * One message in the conversation.
 *
 * The last line of a Mondrian reply can carry the reply's sources, and, when the
 * address asks for it, how the server chose the reply.
 *
 * @typedef {{ id: number, role: "visitor" | "mondrian", text: string, sources?: { title: string, url: string }[], how?: { via: string, score: number } }} Message
 */

/**
 * A suggested question, as the server sends it.
 *
 * @typedef {import("../api/client.js").Suggestion} Suggestion
 */

/**
 * One turn of the conversation, as the server sends it.
 *
 * @typedef {import("../api/client.js").Turn} Turn
 */

let lastMessageId = 0;

/** @returns {number} A fresh ID for a message, unique within this page. */
function nextMessageId() {
  lastMessageId += 1;
  return lastMessageId;
}

/** The composition shown before any topic has been named. */
export const DEFAULT_LAYOUT = "home";

/**
 * What the visitor has heard: the topics whose replies Mondrian has given, the
 * entries of them, and the plain-worded questions the visitor has already tried.
 *
 * An entry is named by its `topicId/entryId` key, as the server names them.
 *
 * @typedef {object} Heard
 * @property {Set<string>} topicIds - The topics Mondrian has spoken from.
 * @property {Set<string>} entryKeys - The entries Mondrian has said, as `topicId/entryId` keys.
 * @property {Set<string>} clickedChipLabels - The plain-worded suggestions the visitor has chosen.
 */

/**
 * Nothing heard yet.
 *
 * @type {Heard}
 */
const NO_HEARD = Object.freeze({
  topicIds: new Set(),
  entryKeys: new Set(),
  clickedChipLabels: new Set(),
});

/** The conversation before anything has been said. */
const EMPTY = Object.freeze({
  messages: [],
  chips: [],
  layout: DEFAULT_LAYOUT,
  isTyping: false,
  error: null,
  heard: NO_HEARD,
  topicGraph: null,
});

/**
 * The topics Mondrian speaks in his own voice: the reply he makes when no
 * subject answers, and the one he makes when two weigh the same. They are not
 * part of the conversation the visitor walks, so hearing them marks nothing.
 */
const SERVER_OWN_TOPIC_IDS = new Set(["fallback", "clarify"]);

/**
 * Notes what a reply let the visitor hear.
 *
 * The topic is heard when any entry of it was said, and the entry with it. A
 * reply in the server's own voice records nothing, and a reply that names no
 * topic (a turn from a server that does not speak of one) records nothing
 * either. Nothing is recorded until the reply has been given in full.
 *
 * @param {Heard} heard - What the visitor has heard so far.
 * @param {Turn} turn - The reply Mondrian gave.
 * @returns {Heard} The heard record, with the reply added.
 */
export function recordHeardTurn(heard, turn) {
  if (typeof turn?.topic !== "string" || SERVER_OWN_TOPIC_IDS.has(turn.topic)) return heard;

  const entryKey = typeof turn.entry === "string" ? `${turn.topic}/${turn.entry}` : null;
  const alreadyHeard = heard.topicIds.has(turn.topic) && (entryKey === null || heard.entryKeys.has(entryKey));
  if (alreadyHeard) return heard;

  return {
    topicIds: new Set([...heard.topicIds, turn.topic]),
    entryKeys: entryKey === null ? heard.entryKeys : new Set([...heard.entryKeys, entryKey]),
    clickedChipLabels: heard.clickedChipLabels,
  };
}

/**
 * Notes that the visitor has chosen a suggestion that is only words.
 *
 * A suggestion with no topic names no place in the conversation: where its
 * words lead is decided by the visitor's own asking. Its being chosen is the
 * only thing that can be recorded about it. A suggestion that continues the
 * topic, or names one, is not only words, and is heard with the reply instead.
 *
 * @param {Heard} heard - What the visitor has heard so far.
 * @param {Suggestion} suggestion - The suggestion the visitor chose.
 * @returns {Heard} The heard record, with the choice added.
 */
export function recordChipClick(heard, suggestion) {
  if (typeof suggestion?.label !== "string") return heard;
  if (suggestion.continue === true || suggestion.topic !== undefined) return heard;
  if (heard.clickedChipLabels.has(suggestion.label)) return heard;

  return {
    topicIds: heard.topicIds,
    entryKeys: heard.entryKeys,
    clickedChipLabels: new Set([...heard.clickedChipLabels, suggestion.label]),
  };
}

/**
 * Works out which topics are grayed: the ones the visitor has heard all of
 * that they can be offered.
 *
 * - A topic whose questions lead nowhere further (a leaf, such as `colour`)
 *   grays once it has been heard.
 * - A topic whose questions lead on to others (a parent) grays once every
 *   topic it leads to is grayed. The topics lead round in circles (jazz leads
 *   to New York, and New York back to jazz), so a parent also grays once every
 *   entry of it has been heard, or no topic in a circle could ever gray.
 *
 * Graying one topic can gray its parents, so the rules are applied again and
 * again until nothing more changes. With a dozen topics that is quick.
 *
 * @param {import("../api/client.js").TopicGraph | null} topicGraph - The conversation's shape, or `null` if it is not known.
 * @param {Heard} heard - What the visitor has heard.
 * @returns {Set<string>} The IDs of the grayed topics. Empty when the shape is not known.
 */
export function computeGrayedTopicIds(topicGraph, heard) {
  const grayedTopicIds = new Set();
  if (!Array.isArray(topicGraph?.topics)) return grayedTopicIds;

  const knownTopicIds = new Set(topicGraph.topics.map((topic) => topic.id));

  let somethingChanged = true;
  while (somethingChanged) {
    somethingChanged = false;

    for (const topic of topicGraph.topics) {
      if (grayedTopicIds.has(topic.id)) continue;

      // A topic the shape does not hold cannot be offered, so it cannot hold its parent back.
      const childTopicIds = topic.childTopicIds.filter((childId) => knownTopicIds.has(childId));
      const isLeaf = childTopicIds.length === 0;

      const shouldGray = isLeaf
        ? heard.topicIds.has(topic.id)
        : childTopicIds.every((childId) => grayedTopicIds.has(childId)) ||
          topic.entryIds.every((entryId) => heard.entryKeys.has(`${topic.id}/${entryId}`));

      if (shouldGray) {
        grayedTopicIds.add(topic.id);
        somethingChanged = true;
      }
    }
  }

  return grayedTopicIds;
}

/**
 * Whether a suggestion is grayed, given the grayed topics and what was heard.
 *
 * A suggestion that continues the topic always leads to something not yet
 * said, so it never grays. One that names a topic grays with that topic. One
 * that names an entry of a topic as well asks a question already answered
 * once that entry has been heard, so it grays then too, even while the rest
 * of its topic is still to hear. One that is only words grays once the
 * visitor has chosen it.
 *
 * @param {Suggestion} suggestion - The suggestion offered.
 * @param {Set<string>} grayedTopicIds - From {@link computeGrayedTopicIds}.
 * @param {Heard} heard - What the visitor has heard.
 * @returns {boolean} Whether to show it grayed.
 */
export function isSuggestionGrayed(suggestion, grayedTopicIds, heard) {
  if (suggestion?.continue === true) return false;
  if (typeof suggestion?.topic === "string") {
    const entryHeard =
      typeof suggestion.entry === "string" &&
      heard.entryKeys.has(`${suggestion.topic}/${suggestion.entry}`);
    return grayedTopicIds.has(suggestion.topic) || entryHeard;
  }
  return heard.clickedChipLabels.has(suggestion?.label);
}

/**
 * How long to show the "…" for a line.
 *
 * @param {string} line - The line about to be shown.
 * @returns {number} A delay in milliseconds, between {@link TYPING_MINIMUM_MS} and {@link TYPING_MAXIMUM_MS}.
 */
export function typingDelayFor(line) {
  return Math.min(TYPING_MAXIMUM_MS, TYPING_MINIMUM_MS + line.length * TYPING_PER_CHARACTER_MS);
}

/**
 * Pauses for a moment, unless the pause should be skipped.
 *
 * @param {number} milliseconds - How long to pause. Zero or less skips the pause.
 * @param {AbortSignal} signal - Ends the pause early.
 * @returns {Promise<void>} Resolves when the pause ends or is cancelled.
 */
function pause(milliseconds, signal) {
  if (milliseconds <= 0 || signal.aborted) return Promise.resolve();

  return new Promise((resolve) => {
    /** Ends the pause early, without going on to show anything. */
    const cancel = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, milliseconds);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

/**
 * Chooses what to tell the visitor when something did not get through.
 *
 * Only being asked too quickly is named, because the visitor can do something
 * about it: wait. Whatever else went wrong keeps the wording the page chooses
 * for it, whatever words the server used: a conversation with a painter cannot
 * be interrupted by a message about servers and status codes.
 *
 * @param {import("../api/client.js").ApiError} error - What went wrong.
 * @param {string} otherwise - What to say when the error is nothing the visitor can act on.
 * @returns {string} A message that is safe to show.
 */
function describe(error, otherwise) {
  return error.code === "RATE_LIMITED" ? RATE_LIMITED : otherwise;
}

/**
 * The target a chosen suggestion sends back to the server.
 *
 * @param {Suggestion} suggestion - The suggestion the visitor chose.
 * @returns {object | undefined} Its target, or undefined for a suggestion that is only text.
 */
function targetOf(suggestion) {
  const { topic, entry, continue: goOn } = suggestion ?? {};
  if (goOn === true) return { continue: true };
  if (topic === undefined) return undefined;
  return entry === undefined ? { topic } : { topic, entry };
}

/** Said when a turn arrives with nothing in it: a reply that says this keeps the conversation going. */
const SILENCE = "The moment passed without words. Ask me again.";

/**
 * The lines of Mondrian's reply, one per turn of the server.
 *
 * A server that sent nothing is not allowed to end the conversation silently.
 *
 * @param {Turn} turn - The turn.
 * @returns {string[]} At least one line.
 */
function linesOf(turn) {
  const lines = (Array.isArray(turn?.messages) ? turn.messages : []).filter(
    (line) => typeof line === "string" && line !== "",
  );
  return lines.length > 0 ? lines : [SILENCE];
}

/**
 * What a turn holds in a field that must be a list, such as its suggestions.
 * A turn that holds nothing there is shown with none, rather than stopping the page.
 *
 * @param {unknown} list - The field of the turn.
 * @returns {unknown[]} The list, or an empty one.
 */
function listOf(list) {
  return Array.isArray(list) ? list : [];
}

/**
 * Runs one conversation with Mondrian.
 *
 * The hook opens the conversation when the component mounts, sends the visitor's
 * messages, shows Mondrian's lines one at a time behind the "…", and deals with
 * failures.
 *
 * It also remembers what the visitor has heard - the topics Mondrian has
 * answered with, the entries of them, and the plain-worded questions already
 * tried - and asks the server once for the conversation's shape, so that the
 * page can tell which suggestions lead somewhere already heard.
 *
 * @param {object} [options]
 * @param {boolean} [options.reducedMotion] - Skip the pauses (requirement N5).
 * @param {(line: string) => number} [options.typingDelay] - How long to pause
 * before a line. Tests pass their own.
 * @param {boolean} [options.showHow] - Record, on the last line of each reply,
 * how the server chose it (`match`). For the demonstration: shown when the
 * address asks for it.
 * @returns {{
 *   status: string,
 *   ready: boolean,
 *   messages: Message[],
 *   chips: Suggestion[],
 *   layout: string,
 *   isTyping: boolean,
 *   error: { text: string, canRetry: boolean } | null,
 *   heard: Heard,
 *   isChipGrayed: (suggestion: Suggestion) => boolean,
 *   send: (text: string, suggestion?: Suggestion) => Promise<void>,
 *   retry: () => Promise<void>,
 *   restart: () => void,
 * }} The conversation, and the things the visitor can do with it.
 */
export function useConversation({
  reducedMotion = false,
  typingDelay = typingDelayFor,
  showHow = false,
} = {}) {
  const [state, setState] = useState({ ...EMPTY, status: Status.OPENING, isTyping: true });

  /** The ID the server gave this conversation. */
  const sessionId = useRef(null);
  /** The request in flight, if any, so that it can be cancelled. */
  const inFlight = useRef(null);
  /** The last message that did not get through, so that "Try again" can resend it. */
  const unsent = useRef(null);
  /** The latest options, readable from callbacks that are created once. */
  const latest = useRef({ reducedMotion, typingDelay, showHow });

  useEffect(() => {
    latest.current = { reducedMotion, typingDelay, showHow };
  }, [reducedMotion, typingDelay, showHow]);

  /**
   * Shows Mondrian's lines one at a time.
   *
   * The composition changes with his first line, and the suggestions arrive
   * with his last (requirements F9 and F11).
   *
   * @param {Turn} turn - The turn to show.
   * @param {AbortSignal} signal - Stops showing the lines.
   * @param {boolean} withPauses - Whether to wait before each line.
   * @returns {Promise<boolean>} Whether every line was shown.
   */
  const showLines = useCallback(async (turn, signal, withPauses) => {
    const lines = linesOf(turn);

    for (const [index, text] of lines.entries()) {
      if (withPauses) {
        await pause(latest.current.reducedMotion ? 0 : latest.current.typingDelay(text), signal);
      }
      // The conversation was ended or started again while waiting.
      if (signal.aborted) return false;

      const isFirst = index === 0;
      const isLast = index === lines.length - 1;
      const sources = isLast ? listOf(turn.sources) : [];
      // How the reply was chosen belongs to its last line, and is recorded only when asked for.
      const how = isLast && latest.current.showHow ? turn.match : undefined;
      // Taken here, outside the function below. React may call that function more than once, and it
      // should change nothing.
      const id = nextMessageId();

      setState((previous) => ({
        ...previous,
        status: isLast ? Status.READY : Status.SENDING,
        isTyping: !isLast,
        ...(isFirst ? { layout: turn.layout } : {}),
        // The reply is heard with its last line: a reply interrupted before its
        // last line was never given, and so was never heard.
        ...(isLast
          ? { chips: listOf(turn.chips), error: null, heard: recordHeardTurn(previous.heard, turn) }
          : {}),
        messages: [
          ...previous.messages,
          {
            id,
            role: "mondrian",
            text,
            ...(sources.length > 0 ? { sources } : {}),
            ...(how ? { how } : {}),
          },
        ],
      }));
    }

    return true;
  }, []);

  /**
   * Asks for the conversation's shape, which tells which suggestions lead
   * somewhere the visitor has already heard.
   *
   * Without it no topic grays, only a question already answered, and that is
   * all: a server that does not serve the shape is not an error the visitor
   * needs to hear about. The shape is
   * asked for with every opening, so that a conversation begun again - after
   * a failure, or at the visitor's wish - has it too.
   *
   * @param {AbortSignal} signal - Cancels the asking.
   * @returns {Promise<void>}
   */
  const loadTopicGraph = useCallback(async (signal) => {
    try {
      const topicGraph = await api.getGraph({ signal });
      // A conversation begun again in the meantime has asked for the shape itself.
      if (!signal.aborted) setState((previous) => ({ ...previous, topicGraph }));
    } catch {
      // Left out on purpose: the page works without knowing the shape.
    }
  }, []);

  /**
   * Starts the conversation from the beginning.
   *
   * @param {AbortController} controller - Cancels the opening request.
   */
  const open = useCallback(
    async (controller) => {
      const { signal } = controller;
      sessionId.current = null;
      unsent.current = null;
      setState({ ...EMPTY, status: Status.OPENING, isTyping: true });
      loadTopicGraph(signal);

      try {
        const turn = await api.startConversation({ signal });
        if (signal.aborted) return;

        // A conversation is needed: the id is how the server keeps Mondrian's
        // memory of what was said. An opening that names none cannot be joined.
        if (typeof turn?.sessionId !== "string") {
          throw new TypeError("The server opened no conversation.");
        }
        sessionId.current = turn.sessionId;
        // The opening is already waited for, so it needs no further pauses.
        await showLines(turn, signal, false);
      } catch (error) {
        // Only this conversation's own giving-up is ignored. Anything else,
        // whatever the error calls itself, is a failure the visitor must see.
        if (signal.aborted) return;

        setState({
          ...EMPTY,
          status: Status.FAILED,
          error: { text: describe(error, OPENING_FAILED), canRetry: true },
        });
      } finally {
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [showLines, loadTopicGraph],
  );

  /**
   * Sends the visitor's message and shows the reply as it arrives.
   *
   * @param {string} rawText - What the visitor typed, or the suggestion they chose.
   * @param {Suggestion} [suggestion] - The chosen suggestion, which carries its target.
   */
  const send = useCallback(
    async (rawText, suggestion) => {
      const text = rawText.trim();
      // Nothing can be sent until a conversation is open, and only one message at a time.
      if (sessionId.current === null || inFlight.current !== null || !text) return;

      const controller = new AbortController();
      inFlight.current = controller;
      unsent.current = { text, suggestion };

      const visitorMessage = { id: nextMessageId(), role: "visitor", text };
      setState((previous) => ({
        ...previous,
        status: Status.SENDING,
        isTyping: true,
        chips: [],
        error: null,
        messages: [...previous.messages, visitorMessage],
      }));

      try {
        const turn = await api.sendMessage({
          sessionId: sessionId.current,
          message: text,
          intent: targetOf(suggestion),
          signal: controller.signal,
        });

        // A conversation left alone expires on the server after half an hour,
        // and it then quietly opens a new one to answer. The reply says which
        // conversation answered, and it is followed: everything else would send
        // the rest of the talk to a conversation that is already gone.
        if (typeof turn?.sessionId === "string") sessionId.current = turn.sessionId;

        // A question of plain words is heard when it is answered: a send that
        // fails takes back the visitor's message, and takes this back with it.
        setState((previous) => ({ ...previous, heard: recordChipClick(previous.heard, suggestion) }));

        await showLines(turn, controller.signal, true);
      } catch (error) {
        // Only this conversation's own giving-up is ignored. A response that
        // calls itself cancelled, when nothing here cancelled it, is a failure
        // the visitor must see (the message is taken back below), not a reply
        // to wait for.
        if (controller.signal.aborted) return;

        // Take the message back, so that the visitor can send it again.
        setState((previous) => ({
          ...previous,
          status: Status.FAILED,
          isTyping: false,
          messages: previous.messages.filter((message) => message.id !== visitorMessage.id),
          error: { text: describe(error, MESSAGE_FAILED), canRetry: true },
        }));
      } finally {
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [showLines],
  );

  /** Sends again the last message that did not get through. */
  const retry = useCallback(() => {
    const last = unsent.current;
    if (sessionId.current === null) {
      const controller = new AbortController();
      inFlight.current = controller;
      return open(controller);
    }
    return last === null ? Promise.resolve() : send(last.text, last.suggestion);
  }, [send, open]);

  /** Ends this conversation and starts a new one. */
  const restart = useCallback(() => {
    const previousId = sessionId.current;
    inFlight.current?.abort();

    if (previousId !== null) {
      // Best effort: a conversation left open expires on the server by itself.
      api.endConversation(previousId).catch(() => {});
    }

    const controller = new AbortController();
    inFlight.current = controller;
    open(controller);
  }, [open]);

  useEffect(() => {
    const controller = new AbortController();
    inFlight.current = controller;
    open(controller);

    // Whatever is in flight when the component goes away, and not only the opening: a reply that
    // is on its way is cancelled too. In development React mounts a component twice to shake out
    // what is not cleaned up; the first opening is cancelled here and its answer is not used,
    // though the server keeps what that request already made until it expires by itself.
    return () => inFlight.current?.abort();
  }, [open]);

  // After a message fails the visitor may want to type something else, so the composer stays usable.
  // After the opening itself fails there is no conversation yet, and nothing to send to: the page keeps
  // the composer closed until "Try again" opens one.
  const ready = state.status === Status.READY || state.status === Status.FAILED;

  // Worked out again only when something new is heard, or the shape arrives.
  const grayedTopicIds = useMemo(
    () => computeGrayedTopicIds(state.topicGraph, state.heard),
    [state.topicGraph, state.heard],
  );

  /**
   * Whether the page should show a suggestion grayed. It can still be chosen.
   *
   * @param {Suggestion} suggestion - The suggestion offered.
   * @returns {boolean} Whether to show it grayed.
   */
  const isChipGrayed = useCallback(
    (suggestion) => isSuggestionGrayed(suggestion, grayedTopicIds, state.heard),
    [grayedTopicIds, state.heard],
  );

  return {
    status: state.status,
    ready,
    messages: state.messages,
    chips: state.chips,
    layout: state.layout,
    isTyping: state.isTyping,
    error: state.error,
    heard: state.heard,
    isChipGrayed,
    send,
    retry,
    restart,
  };
}
