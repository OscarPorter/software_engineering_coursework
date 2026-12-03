import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";

import { createApp } from "../app.js";
import { DEFAULT_MESSAGES_PER_MINUTE, limitFromSetting } from "../security.js";
import { createSessionStore } from "../sessions.js";

/**
 * The content security policy the server must send, written out here. A change
 * to the policy in `security.js` is therefore a change to this test, and has to
 * be explained in the commit that makes it.
 */
const POLICY = {
  "default-src": "'self'",
  "script-src": "'self'",
  "script-src-attr": "'none'",
  "style-src": "'self'",
  "connect-src": "'self'",
  "img-src": "'self'",
  "font-src": "'self'",
  "object-src": "'none'",
  "base-uri": "'self'",
  "form-action": "'self'",
  "frame-ancestors": "'none'",
};

/** The other headers, with the value the server must send. */
const HEADERS = {
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "origin-agent-cluster": "?1",
  "referrer-policy": "no-referrer",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "x-dns-prefetch-control": "off",
  "x-download-options": "noopen",
  "x-frame-options": "SAMEORIGIN",
  "x-permitted-cross-domain-policies": "none",
  "x-xss-protection": "0",
};

/**
 * Splits a policy header into its directives.
 *
 * @param {string} header - The policy, as sent.
 * @returns {Record<string, string>} Each directive with its value.
 */
function directivesOf(header) {
  return Object.fromEntries(
    header.split(";").map((directive) => {
      const [name, ...value] = directive.trim().split(/\s+/);
      return [name, value.join(" ")];
    }),
  );
}

describe("security headers", () => {
  let root;
  let app;

  beforeEach(() => {
    // A stand-in for client/dist, so that the page is among the answers.
    root = mkdtempSync(join(tmpdir(), "mondrian-security-"));
    const build = join(root, "dist");
    mkdirSync(build);
    writeFileSync(join(build, "index.html"), "<!doctype html><title>The page</title>");

    app = createApp({ sessions: createSessionStore(), clientDirectory: build });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const answers = [
    ["an answer", () => request(app).get("/api/health")],
    ["a reply", () => request(app).post("/api/chat").send({ message: "hello" })],
    ["a rejected request", () => request(app).post("/api/chat").send({})],
    [
      "a body that is not JSON",
      () =>
        request(app).post("/api/chat").set("Content-Type", "application/json").send("{ not json"),
    ],
    [
      "a body that is too large",
      () =>
        request(app)
          .post("/api/chat")
          .send({ message: "a".repeat(20_000) }),
    ],
    ["an unknown address", () => request(app).get("/api/nothing")],
    ["the page", () => request(app).get("/").set("Accept", "text/html")],
    ["a built file", () => request(app).get("/index.html")],
  ];

  for (const [name, answer] of answers) {
    test(`${name} carries every security header`, async () => {
      const response = await answer();

      assert.ok(response.headers["content-security-policy"], "no content security policy");
      for (const [header, value] of Object.entries(HEADERS)) {
        assert.equal(response.headers[header], value, header);
      }
    });
  }

  test("the content security policy allows the page only what it uses", async () => {
    const response = await request(app).get("/");

    assert.deepEqual(directivesOf(response.headers["content-security-policy"]), POLICY);
  });

  test("the server does not name the framework it is built with", async () => {
    const response = await request(app).get("/api/health");

    assert.equal(response.headers["x-powered-by"], undefined);
  });
});

describe("the limit on messages", () => {
  /** Sends a message to the application and returns the response. */
  const send = (application) => request(application).post("/api/chat").send({ message: "hello" });

  test("a visitor may send more messages in a minute than even instant clicking needs", async () => {
    const plain = createApp({ sessions: createSessionStore() });

    // Measured in a browser: a visitor who clicks a suggestion the instant it appears
    // manages 70 turns a minute with movement on. The limit must be above that.
    for (let attempt = 1; attempt <= 71; attempt += 1) {
      const response = await send(plain);

      assert.equal(response.status, 200, `message ${attempt}`);
    }
  });

  test("beyond the limit, a message is refused in the project's error shape", async () => {
    const strict = createApp({ sessions: createSessionStore(), messageLimit: { limit: 3 } });
    for (let attempt = 0; attempt < 3; attempt += 1) await send(strict);

    const response = await send(strict);

    assert.equal(response.status, 429);
    assert.equal(response.body.error.code, "RATE_LIMITED");
    assert.equal(typeof response.body.error.message, "string");
  });

  test("the refusal says when to try again, and still carries the security headers", async () => {
    const strict = createApp({ sessions: createSessionStore(), messageLimit: { limit: 1 } });
    await send(strict);

    const response = await send(strict);

    assert.ok(Number(response.headers["retry-after"]) >= 1, "no Retry-After header");
    assert.ok(response.headers["content-security-policy"], "no content security policy");
  });

  test("opening a conversation counts as a message", async () => {
    const strict = createApp({ sessions: createSessionStore(), messageLimit: { limit: 2 } });
    await request(strict).post("/api/conversation");
    await request(strict).post("/api/conversation");

    const response = await request(strict).post("/api/conversation");

    assert.equal(response.status, 429);
  });

  test("a message that is rejected counts too, so that rubbish cannot be sent freely", async () => {
    const strict = createApp({ sessions: createSessionStore(), messageLimit: { limit: 1 } });
    await request(strict).post("/api/chat").send({});

    const response = await send(strict);

    assert.equal(response.status, 429);
  });

  test("the limit is on sending, not on reading or on ending a conversation", async () => {
    const strict = createApp({ sessions: createSessionStore(), messageLimit: { limit: 1 } });
    const opened = await request(strict).post("/api/conversation");
    await send(strict);
    assert.equal((await send(strict)).status, 429);

    assert.equal((await request(strict).get("/api/health")).status, 200);
    const ended = await request(strict).delete(`/api/conversation/${opened.body.sessionId}`);
    assert.equal(ended.status, 204);
  });

  test("the visitor may send again once the window has passed", async () => {
    const brief = createApp({
      sessions: createSessionStore(),
      messageLimit: { limit: 2, windowMs: 100 },
    });
    for (let attempt = 0; attempt < 3; attempt += 1) await send(brief);

    // The count clears on a timer, so look again until it has.
    let status = 429;
    for (const deadline = Date.now() + 3000; status === 429 && Date.now() < deadline;) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      status = (await send(brief)).status;
    }

    assert.equal(status, 200, "still refused three seconds after a window of a tenth of a second");
  });

  test("the setting accepts only a whole number of messages", () => {
    assert.equal(limitFromSetting(undefined), DEFAULT_MESSAGES_PER_MINUTE);
    assert.equal(limitFromSetting(""), DEFAULT_MESSAGES_PER_MINUTE);
    assert.equal(limitFromSetting("many"), DEFAULT_MESSAGES_PER_MINUTE);
    assert.equal(limitFromSetting("0"), DEFAULT_MESSAGES_PER_MINUTE);
    assert.equal(limitFromSetting("-5"), DEFAULT_MESSAGES_PER_MINUTE);
    assert.equal(limitFromSetting("2.5"), DEFAULT_MESSAGES_PER_MINUTE);
    assert.equal(limitFromSetting("5"), 5);
  });
});
