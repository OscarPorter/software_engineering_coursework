import helmet from "helmet";

/**
 * The security policy of the server: the headers that every response carries.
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
