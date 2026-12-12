/**
 * Where the API lives.
 *
 * In development the page comes from Vite, so the API has its own port. In a
 * build, Express serves the page as well, so the API is at the address the page
 * came from and a plain path is enough. `VITE_API_BASE_URL` overrides both.
 */
const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? "http://localhost:4000" : "");

/** How long to wait for the server before giving up. */
export const TIMEOUT_MS = 8000;

/** The most characters a message may contain. It matches the server's own limit, in server/app.js (requirement F13). */
export const MAX_MESSAGE_LENGTH = 500;

/** Shown when the server cannot be reached at all. */
export const UNREACHABLE_MESSAGE = "The server could not be reached.";

/**
 * One turn of the conversation, as the server sends it.
 *
 * @typedef {object} Turn
 * @property {string} sessionId - The conversation.
 * @property {string} topic - The topic that answered.
 * @property {string} entry - The entry of the topic that was said.
 * @property {string[]} messages - The lines of Mondrian's reply, shown one after another.
 * @property {Suggestion[]} chips - What to suggest next.
 * @property {string} layout - The composition to show.
 * @property {{ title: string, url: string }[]} sources - Where the facts come from.
 * @property {{ via: string, score: number }} match - How the topic was chosen.
 */

/**
 * A suggested question.
 *
 * @typedef {object} Suggestion
 * @property {string} label - The question, shown on the button.
 * @property {string} [topic] - The topic it leads to.
 * @property {string} [entry] - The entry of that topic it leads to.
 * @property {true} [continue] - Set instead of a topic, to ask Mondrian to go on with what he was saying.
 */

/**
 * One topic of the conversation's shape, as the server sends it.
 *
 * @typedef {object} TopicGraphNode
 * @property {string} id - The topic.
 * @property {string[]} entryIds - The entries the topic holds.
 * @property {string[]} childTopicIds - The other topics the topic's suggested questions lead to.
 */

/**
 * The conversation's shape, as the server sends it: which topics there are,
 * the entries each holds, and which topics each one's questions lead on to.
 *
 * @typedef {object} TopicGraph
 * @property {TopicGraphNode[]} topics - One node per topic.
 */

/**
 * An error from the API, in a form the interface can act on.
 */
export class ApiError extends Error {
  /**
   * @param {string} message - A message that is safe to show to the visitor.
   * @param {object} [details]
   * @param {string} [details.code] - A short code naming the kind of error.
   * @param {number} [details.status] - The HTTP status, if there was a response.
   * @param {unknown} [details.cause] - The underlying error, if any.
   */
  constructor(message, { code = "UNKNOWN", status, cause } = {}) {
    super(message, { cause });
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

/**
 * Names the kind of error from an HTTP status.
 *
 * @param {number} status - The HTTP status.
 * @returns {string} A code.
 */
function codeFor(status) {
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "SERVER_ERROR";
  return "HTTP_ERROR";
}

/**
 * Picks the message to show for an error response.
 *
 * The server's own message is used when it sends one.
 *
 * @param {number} status - The HTTP status.
 * @param {any} data - The parsed body, if any.
 * @returns {string} A message that is safe to show to the visitor.
 */
function messageFor(status, data) {
  return data?.error?.message ?? `The server answered with an error (${status}).`;
}

/**
 * Calls the API.
 *
 * Every request gives up after {@link TIMEOUT_MS}, and can also be cancelled by
 * its caller through `signal`. Failures are reported as {@link ApiError}, with a
 * message that is safe to show.
 *
 * @param {string} path - The route, such as `/api/chat`.
 * @param {object} [options]
 * @param {"GET" | "POST" | "DELETE"} [options.method] - The HTTP method.
 * @param {unknown} [options.body] - Sent as JSON.
 * @param {AbortSignal} [options.signal] - Cancels the request.
 * @returns {Promise<any>} The parsed response.
 * @throws {ApiError} If the request fails, or the server answers with an error.
 */
async function request(path, { method = "GET", body, signal } = {}) {
  const controller = new AbortController();

  /** Aborts this request when its caller cancels. */
  const followCaller = () => controller.abort();
  signal?.addEventListener("abort", followCaller);
  // A caller that has already given up sends no event, so it is followed at once.
  if (signal?.aborted) controller.abort();

  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new ApiError(messageFor(response.status, data), {
        code: data?.error?.code ?? codeFor(response.status),
        status: response.status,
      });
    }

    return response.status === 204 ? null : data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (signal?.aborted) {
      throw new ApiError("The request was cancelled.", { code: "ABORTED", cause: error });
    }
    // The server could not be reached, or did not answer in time.
    throw new ApiError(UNREACHABLE_MESSAGE, { code: "NETWORK", cause: error });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", followCaller);
  }
}

/** The calls the interface makes to the Express backend. */
export const api = {
  /**
   * Opens a conversation and returns Mondrian's opening reply.
   *
   * @param {object} [options] - Passed to {@link request}.
   * @returns {Promise<Turn>}
   */
  startConversation: (options) => request("/api/conversation", { method: "POST", ...options }),

  /**
   * Sends the visitor's message and returns Mondrian's reply.
   *
   * @param {{ sessionId: string, message: string, intent?: object }} turn - The
   * conversation, the message, and the suggestion the visitor chose, if any.
   * @param {object} [options] - Passed to {@link request}.
   * @returns {Promise<Turn>}
   */
  sendMessage: ({ sessionId, message, intent, ...options }) =>
    request("/api/chat", { method: "POST", body: { sessionId, message, intent }, ...options }),

  /**
   * Ends a conversation.
   *
   * @param {string} sessionId - The conversation to end.
   * @param {object} [options] - Passed to {@link request}.
   * @returns {Promise<null>}
   */
  endConversation: (sessionId, options) =>
    request(`/api/conversation/${encodeURIComponent(sessionId)}`, { method: "DELETE", ...options }),

  /**
   * The conversation's shape: which topics there are, the entries each holds,
   * and which topics each one's questions lead on to.
   *
   * @param {object} [options] - Passed to {@link request}.
   * @returns {Promise<TopicGraph>}
   */
  getGraph: (options) => request("/api/graph", options),
};
