import "dotenv/config";

import { createApp } from "./app.js";
import { createSessionStore } from "./sessions.js";

const port = process.env.PORT || 4000;
const corsOrigin = process.env.CORS_ORIGIN || "http://localhost:5173";

const app = createApp({ corsOrigin, sessions: createSessionStore() });

const server = app.listen(port, () => {
  console.log(`Piet Mondrian API running at http://localhost:${port}`);
});

/** Stops accepting new connections and exits once the open ones have finished. */
function shutdown() {
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
