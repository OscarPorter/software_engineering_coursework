import helmet from "helmet";
import { rateLimit } from "express-rate-limit";

/**
 * The security policy of the server: the headers that every response carries,
 * and the limit on how many messages one address may send.
 *
 * They are set before any route runs, so an answer, an error and the page
 * itself are all covered. The content security policy is the most important of
 * them. It tells the browser what the page may load, and from where. Ours
 * allows the page's own script, stylesheet, fonts and images, and its calls to
 * the API, from the address the page came from, and nothing from anywhere
 * else. So a script injected into the page does not run, whoever injected it,
 * and the page cannot be shown inside another site's frame.
 *
 * The policy matters when the server serves the page, which it does in a build
 * (see `frontend.js`). In development Vite serves the page, and these headers
 * travel only with the API's answers.
 *
 * Helmet is used rather than a list of headers of our own, because it is kept
 * up to date by its maintainers and is the usual choice for Express. It has no
 * dependencies of its own. `ARCHITECTURE.md` lists every header and what it
 * protects against.
 */

/**
 * What the page may load, and from where.
 *
 * Helmet's own default policy is not used, for two reasons. It allows styles
 * from any secure address and written inline, which the page does not need.
 * And it asks the browser to upgrade every request to HTTPS, which would stop
 * an application served over plain HTTP, as this one is, from loading anything.
 */
const CONTENT_SECURITY_POLICY = {
  useDefaults: false,
  directives: {
    // Everything the page loads must come from the address the page came from.
    "default-src": ["'self'"],
    // The page's script. Written scripts, in the markup, are refused.
    "script-src": ["'self'"],
    "script-src-attr": ["'none'"],
    // The page's stylesheet. It has none written inline.
    "style-src": ["'self'"],
    // Whom the page may talk to: only the API, at the same address.
    "connect-src": ["'self'"],
    "img-src": ["'self'"],
    "font-src": ["'self'"],
    // No plugins, and no changing where the page's own addresses lead.
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    // The page is never shown inside another site's frame.
    "frame-ancestors": ["'none'"],
  },
};

/**
 * Middleware that sets the security headers on every response.
 *
 * @returns {import("express").RequestHandler} The middleware.
 */
export function securityHeaders() {
  return helmet({ contentSecurityPolicy: CONTENT_SECURITY_POLICY });
}

/** The most messages one address may send in a minute, unless the `MESSAGES_PER_MINUTE` setting says otherwise. */
export const DEFAULT_MESSAGES_PER_MINUTE = 120;

/**
 * The limit to use, from what the `MESSAGES_PER_MINUTE` setting says.
 *
 * Anything other than a positive whole number means the default, so that a
 * mistake in the setting cannot switch the limit off or refuse every visitor.
 *
 * @param {string | undefined} setting - The setting's value, as read from the environment.
 * @returns {number} The most messages one address may send in a minute.
 */
export function limitFromSetting(setting) {
  const number = Number(setting);
  return Number.isInteger(number) && number > 0 ? number : DEFAULT_MESSAGES_PER_MINUTE;
}

/**
 * Middleware that limits how many messages one address may send.
 *
 * The limit of {@link DEFAULT_MESSAGES_PER_MINUTE} was chosen by measurement.
 * A visitor who clicks a suggested question the instant it appears manages 70
 * turns a minute, because each reply waits before it is shown. With movement
 * reduced nothing waits, and a script can send over 3,000. So 120 is above
 * anything a person does, and far below what a script does.
 *
 * It counts every request that writes: sending a message, and opening a
 * conversation. A message that is rejected for being empty counts too, so that
 * rubbish cannot be sent freely. Reading and ending a conversation are not
 * counted. From its first message, an address may send its quota in the minute
 * that follows; then the count starts again.
 *
 * The count is kept in the server's memory. It is bounded: the store forgets an
 * address that has sent nothing for two minutes.
 *
 * @param {{ windowMs?: number, limit?: number }} [options]
 * @param {number} [options.windowMs] - How long to count over.
 * @param {number} [options.limit] - The most messages one address may send in that time.
 * @returns {import("express").RequestHandler} The middleware.
 */
export function messageLimiter({ windowMs = 60_000, limit = DEFAULT_MESSAGES_PER_MINUTE } = {}) {
  return rateLimit({
    windowMs,
    limit,
    // The project's error shape, with the code the interface already understands.
    message: {
      error: { code: "RATE_LIMITED", message: "Too many messages. Wait a minute, then try again." },
    },
    // Tell the client how many messages remain, and when the count clears.
    standardHeaders: "draft-8",
    legacyHeaders: false,
  });
}
