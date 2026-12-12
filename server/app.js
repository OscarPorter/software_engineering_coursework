import cors from "cors";
import express from "express";

import { buildTopicGraph } from "./conversation/knowledge.js";
import { createFrontendRouter } from "./frontend.js";
import { applyTurn, content, respond } from "./matcher.js";
import persona from "./persona.json" with { type: "json" };
import { messageLimiter, securityHeaders } from "./security.js";
import { createSessionStore } from "./sessions.js";

/** The most characters a message may contain (requirement F13). */
export const MAX_MESSAGE_LENGTH = 500;

/** The largest request body the API reads. */
const BODY_LIMIT = "16kb";

/** The origin allowed to call the API when none is configured: the Vite dev server. */
const DEFAULT_CORS_ORIGIN = "http://localhost:5173";

/** The topic that answers when a conversation opens. */
const OPENING_TOPIC = "greeting";

/** The keys a suggestion's target may have. */
const INTENT_KEYS = ["topic", "entry", "continue"];

/**
 * Checks a chat message before it reaches the conversation logic.
 *
 * @param {unknown} message - The `message` field of the request body.
 * @returns {{ code: string, message: string } | null} An error, or `null` when
 * the message is acceptable.
 */
export function validateMessage(message) {
  if (typeof message !== "string") {
    return { code: "INVALID_MESSAGE", message: "The message must be text." };
  }
  if (message.trim().length === 0) {
    return { code: "EMPTY_MESSAGE", message: "The message cannot be empty." };
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return {
      code: "MESSAGE_TOO_LONG",
      message: `The message cannot be longer than ${MAX_MESSAGE_LENGTH} characters.`,
    };
  }
  return null;
}

/**
 * Checks the target of a chosen suggestion, if the client sent one.
 *
 * The target is only a shortcut to a topic. If it points at a topic that no
 * longer exists, the visitor's words decide instead, so an old suggestion never
 * becomes an error for the visitor.
 *
 * @param {unknown} intent - The `intent` field of the request body.
 * @returns {{ code: string, message: string } | null} An error, or `null` when
 * the target is acceptable.
 */
export function validateIntent(intent) {
  if (intent === undefined) return null;

  const isObject = typeof intent === "object" && intent !== null && !Array.isArray(intent);
  const keys = isObject ? Object.keys(intent) : [];
  const wellFormed =
    isObject &&
    keys.every((key) => INTENT_KEYS.includes(key)) &&
    keys.every((key) =>
      key === "continue" ? intent[key] === true : typeof intent[key] === "string",
    );

  if (!wellFormed) {
    return {
      code: "INVALID_INTENT",
      message: "The chosen suggestion is not one the server understands.",
    };
  }
  return null;
}

/**
 * Tells the CORS middleware whether the origin of a request is allowed.
 *
 * The header that permits cross-origin access is then sent to the configured
 * origin and to no other. (With a plain string, the middleware sends the header
 * to everyone and leaves the browser to do the checking.)
 *
 * @param {string} allowedOrigin - The one origin that may read API responses.
 * @returns {(requestOrigin: string | undefined, callback: (error: null, allowed: boolean) => void) => void}
 * The origin check for the middleware.
 */
function allowOnly(allowedOrigin) {
  return (requestOrigin, callback) => callback(null, requestOrigin === allowedOrigin);
}

/**
 * Plays one turn: decides what Mondrian says, records it in the conversation and
 * builds the response for the client.
 *
 * @param {import("./sessions.js").Session} session - The conversation.
 * @param {{ text: string, intent?: unknown }} input - What the visitor said, and
 * the suggestion they chose, if any.
 * @param {object[]} [extraSuggestions] - Suggested questions to offer after the turn's own.
 * @returns {object} The turn, as sent to the client.
 */
function playTurn(session, input, extraSuggestions = []) {
  const turn = respond(input, session);
  applyTurn(session, turn);

  return {
    sessionId: session.id,
    topic: turn.topic,
    entry: turn.entry,
    messages: turn.messages,
    // The turn's own suggested questions come first, and whatever is offered with them after.
    chips: [...turn.chips, ...extraSuggestions.map((chip) => ({ ...chip }))],
    layout: turn.layout,
    sources: turn.sources,
    match: turn.match,
  };
}

/**
 * Creates the Express application, with its routes and middleware.
 *
 * The app is built separately from starting the server, so that tests can call
 * the routes without opening a port.
 *
 * @param {object} [options]
 * @param {string} [options.corsOrigin] - The only origin allowed to call the API.
 * @param {ReturnType<typeof createSessionStore>} [options.sessions] - Where
 * conversations are kept.
 * @param {string | null} [options.clientDirectory] - Where the frontend has
 * been built, to serve the page from the same address as the API. `null`, the
 * default, serves the API alone.
 * @param {{ windowMs?: number, limit?: number }} [options.messageLimit] - How
 * many messages one address may send. The default is the server's own limit.
 * @returns {express.Express} The application.
 */
export function createApp({
  corsOrigin = DEFAULT_CORS_ORIGIN,
  sessions = createSessionStore(),
  clientDirectory = null,
  messageLimit = {},
} = {}) {
  const app = express();

  app.disable("x-powered-by");
  // First, so that every answer, every error and the page itself carry them.
  app.use(securityHeaders());
  app.use(cors({ origin: allowOnly(corsOrigin), methods: ["GET", "POST", "DELETE"] }));
  app.use(express.json({ limit: BODY_LIMIT }));

  // On every route that writes, and before anything else, so that even a
  // rejected message is counted.
  const limiter = messageLimiter(messageLimit);

  /** Confirms that the API is running. */
  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  /**
   * The conversation's shape: which topics there are, the entries each holds,
   * and which topics each one's questions lead on to.
   *
   * The page asks for this once, to know which of Mondrian's suggested
   * questions lead somewhere the visitor has already heard. It reads only the
   * content, so it needs no limiter.
   */
  app.get("/api/graph", (_request, response) => {
    response.json(buildTopicGraph(content));
  });

  /**
   * Opens a conversation and returns Mondrian's opening line.
   *
   * The greeting's own suggested questions come first. What `persona.json`
   * offers with them, such as the guided tour, comes after, so that the
   * visitor sees the ordinary questions first.
   */
  app.post("/api/conversation", limiter, (_request, response) => {
    const opening = playTurn(
      sessions.create(),
      { intent: { topic: OPENING_TOPIC } },
      persona.opening,
    );
    response.status(201).json(opening);
  });

  /** Ends a conversation, so that the visitor can start again. */
  app.delete("/api/conversation/:id", (request, response) => {
    sessions.remove(request.params.id);
    response.status(204).end();
  });

  /**
   * Answers a message from the visitor (requirement F12).
   *
   * The body is `{ sessionId, message, intent? }`. The `sessionId` comes from
   * opening the conversation; if it is missing or no longer known, a new
   * conversation starts. The `intent` is the target of the suggestion the
   * visitor chose, if they chose one.
   */
  app.post("/api/chat", limiter, (request, response) => {
    const body = request.body ?? {};

    const messageError = validateMessage(body.message);
    if (messageError) {
      response.status(400).json({ error: messageError });
      return;
    }

    if (body.sessionId !== undefined && typeof body.sessionId !== "string") {
      response.status(400).json({
        error: { code: "INVALID_SESSION", message: "The session ID must be text." },
      });
      return;
    }

    const intentError = validateIntent(body.intent);
    if (intentError) {
      response.status(400).json({ error: intentError });
      return;
    }

    const session = sessions.getOrCreate(body.sessionId);
    response.json(playTurn(session, { text: body.message, intent: body.intent }));
  });

  /** Answers that an address is not a route of this application, in JSON. */
  const notFound = (_request, response) => {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "There is no such route." } });
  };

  // An unknown API route answers with JSON rather than the default HTML page.
  app.use("/api", notFound);

  // The page, when the frontend has been built. It comes after the API, so that
  // an unknown address under /api is never answered with the page.
  const frontend = createFrontendRouter(clientDirectory);
  if (frontend !== null) app.use(frontend);

  // Whatever is left is not a route of this application either.
  app.use(notFound);

  // Errors raised while reading a request are reported as JSON, without details.
  app.use((error, _request, response, _next) => {
    if (error?.type === "entity.parse.failed") {
      response
        .status(400)
        .json({ error: { code: "INVALID_JSON", message: "The body is not valid JSON." } });
      return;
    }
    if (error?.type === "entity.too.large") {
      response
        .status(413)
        .json({ error: { code: "BODY_TOO_LARGE", message: "The request is too large." } });
      return;
    }

    console.error("Unhandled error while serving a request:", error);
    response.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong." } });
  });

  return app;
}
