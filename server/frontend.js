import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

/**
 * The built frontend.
 *
 * `npm run build` writes the frontend into `client/dist`. When that folder
 * holds a page, Express serves it, so the page and the API come from one
 * address and the browser makes no cross-origin requests. Until then, and
 * during development, Vite serves the page and the API is called across
 * origins.
 */

/** Where `npm run build` writes the frontend. */
export const BUILD_DIRECTORY = fileURLToPath(new URL("../client/dist/", import.meta.url));

/**
 * Whether the frontend has been built into a directory.
 *
 * @param {string} directory - Where the build would be.
 * @returns {boolean} True if the directory holds the built page.
 */
export function isBuilt(directory) {
  return existsSync(join(directory, "index.html"));
}

/**
 * The routes that serve the built frontend.
 *
 * They must be mounted after the API routes. An unknown address under `/api`
 * then stays an error, and is never answered with the page.
 *
 * The application has one page, so any other address that a browser opens is
 * answered with it. The test is whether the request asks for HTML, which is
 * what a browser sends when it opens a page. A browser fetching a script asks
 * for anything rather than for HTML, so a missing script stays an error instead
 * of being answered with HTML that cannot run.
 *
 * @param {string | null} directory - Where the build is, or `null` to serve no page.
 * @returns {express.Router | null} The routes, or `null` when there is no build to serve.
 */
export function createFrontendRouter(directory) {
  if (directory === null || !isBuilt(directory)) return null;

  const router = express.Router();
  router.use(express.static(directory));

  router.get(/.*/, (request, response, next) => {
    if (!request.get("accept")?.includes("text/html")) {
      next();
      return;
    }
    response.sendFile(join(directory, "index.html"));
  });

  return router;
}
