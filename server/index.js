import "dotenv/config";

import { createApp } from "./app.js";
import { BUILD_DIRECTORY, isBuilt } from "./frontend.js";
import { limitFromSetting } from "./security.js";
import { createSessionStore } from "./sessions.js";

const port = process.env.PORT || 4000;
const corsOrigin = process.env.CORS_ORIGIN || "http://localhost:5173";

// If the frontend has been built, the server serves the page as well as the API.
const app = createApp({
  corsOrigin,
  sessions: createSessionStore(),
  clientDirectory: BUILD_DIRECTORY,
  messageLimit: { limit: limitFromSetting(process.env.MESSAGES_PER_MINUTE) },
});

const server = app.listen(port, () => {
  console.log(`Piet Mondrian API running at http://localhost:${port}`);
  if (isBuilt(BUILD_DIRECTORY)) {
    console.log(`The page is served from the same address: http://localhost:${port}`);
  }
});

/** Stops accepting new connections and exits once the open ones have finished. */
function shutdown() {
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
