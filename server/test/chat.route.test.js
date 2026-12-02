import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import request from "supertest";

import { createApp, MAX_MESSAGE_LENGTH } from "../app.js";
import { createSessionStore } from "../sessions.js";

/** A question that is answered by the colour topic. */
const QUESTION = "Why only primary colours?";

let app;

beforeEach(() => {
  app = createApp({ sessions: createSessionStore() });
});

/**
 * Sends a chat request.
 *
 * @param {object} body - The request body.
 * @returns {import("supertest").Test} The pending request.
 */
function chat(body) {
  return request(app).post("/api/chat").send(body);
}

describe("GET /api/health", () => {
  test("confirms that the API is running", async () => {
    const response = await request(app).get("/api/health");

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: "ok" });
  });
});

describe("POST /api/chat", () => {
  test("answers with a reply, a layout and follow-up suggestions (requirement F12)", async () => {
    const response = await chat({ message: QUESTION });

    assert.equal(response.status, 200);
    assert.equal(response.body.sessionId.length > 0, true);
    assert.equal(response.body.topic, "colour");
    assert.equal(response.body.entry, "replies");
    assert.ok(response.body.messages.length > 0);
    assert.equal(typeof response.body.messages[0], "string");
    assert.equal(response.body.layout, "colour");
    assert.ok(response.body.chips.length > 0);
    assert.equal(typeof response.body.chips[0].label, "string");
    assert.ok(Array.isArray(response.body.sources));
    assert.equal(response.body.match.via, "keywords");
  });

  test("gives each new conversation its own session ID", async () => {
    const first = await chat({ message: QUESTION });
    const second = await chat({ message: QUESTION });

    assert.notEqual(first.body.sessionId, second.body.sessionId);
  });

  test("continues the same conversation when the session ID is sent back", async () => {
    const first = await chat({ message: QUESTION });
    const second = await chat({ message: QUESTION, sessionId: first.body.sessionId });

    assert.equal(second.body.sessionId, first.body.sessionId);
  });

  test("does not repeat the same reply within one conversation (requirement F5)", async () => {
    const first = await chat({ message: QUESTION });
    const second = await chat({ message: QUESTION, sessionId: first.body.sessionId });

    assert.notDeepEqual(first.body.messages, second.body.messages);
  });

  test("follows the suggestion the visitor chose, even when its words would lead elsewhere", async () => {
    const response = await chat({ message: "x", intent: { topic: "deStijl" } });

    assert.equal(response.status, 200);
    assert.equal(response.body.topic, "deStijl");
    assert.equal(response.body.match.via, "intent");
  });

  test("lets the words decide when a suggestion no longer leads anywhere", async () => {
    const response = await chat({ message: QUESTION, intent: { topic: "gone" } });

    assert.equal(response.status, 200);
    assert.equal(response.body.topic, "colour");
    assert.equal(response.body.match.via, "keywords");
  });

  test('carries on from the last topic when asked to "tell me more" (requirement F7)', async () => {
    const opening = await request(app).post("/api/conversation");

    const reply = await chat({ message: "tell me more", sessionId: opening.body.sessionId });

    assert.equal(reply.status, 200);
    assert.equal(reply.body.topic, "greeting");
    assert.equal(reply.body.match.via, "context");
  });

  test("follows a chosen suggestion that says to continue", async () => {
    const opening = await request(app).post("/api/conversation");

    const reply = await chat({
      message: "More",
      intent: { continue: true },
      sessionId: opening.body.sessionId,
    });

    assert.equal(reply.status, 200);
    assert.equal(reply.body.topic, "greeting");
  });

  test("an expired session ID starts a new conversation instead of failing", async () => {
    // A negative timeout makes every conversation expire immediately.
    const expiring = createApp({ sessions: createSessionStore({ idleTimeoutMs: -1 }) });

    const first = await request(expiring).post("/api/chat").send({ message: QUESTION });
    const second = await request(expiring)
      .post("/api/chat")
      .send({ message: QUESTION, sessionId: first.body.sessionId });

    assert.equal(second.status, 200);
    assert.notEqual(second.body.sessionId, first.body.sessionId);
  });

  test("treats markup as ordinary text", async () => {
    const response = await chat({ message: "<script>alert(1)</script>" });

    assert.equal(response.status, 200);
    assert.equal(response.body.topic, "fallback");
  });
});

describe("POST /api/chat: validation (requirement F13)", () => {
  const invalidBodies = [
    [{}, "INVALID_MESSAGE"],
    [{ message: null }, "INVALID_MESSAGE"],
    [{ message: 42 }, "INVALID_MESSAGE"],
    [{ message: ["hello"] }, "INVALID_MESSAGE"],
    [{ message: "" }, "EMPTY_MESSAGE"],
    [{ message: "   " }, "EMPTY_MESSAGE"],
    [{ message: "a".repeat(MAX_MESSAGE_LENGTH + 1) }, "MESSAGE_TOO_LONG"],
    [{ message: "hello", sessionId: 123 }, "INVALID_SESSION"],
    [{ message: "hello", intent: 123 }, "INVALID_INTENT"],
    [{ message: "hello", intent: [] }, "INVALID_INTENT"],
    [{ message: "hello", intent: { topic: 5 } }, "INVALID_INTENT"],
    [{ message: "hello", intent: { continue: "yes" } }, "INVALID_INTENT"],
    [{ message: "hello", intent: { elsewhere: "deStijl" } }, "INVALID_INTENT"],
  ];

  for (const [body, code] of invalidBodies) {
    test(`rejects ${JSON.stringify(body).slice(0, 60)} with ${code}`, async () => {
      const response = await chat(body);

      assert.equal(response.status, 400);
      assert.equal(response.body.error.code, code);
      assert.equal(typeof response.body.error.message, "string");
    });
  }

  test("accepts a message of exactly the maximum length", async () => {
    const response = await chat({ message: "a".repeat(MAX_MESSAGE_LENGTH) });

    assert.equal(response.status, 200);
  });

  test("rejects a body that is not valid JSON", async () => {
    const response = await request(app)
      .post("/api/chat")
      .set("Content-Type", "application/json")
      .send("{ not json");

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "INVALID_JSON");
  });

  test("rejects a body that is too large", async () => {
    const response = await chat({ message: "a".repeat(20_000) });

    assert.equal(response.status, 413);
    assert.equal(response.body.error.code, "BODY_TOO_LARGE");
  });
});

describe("errors and unknown routes", () => {
  test("an unknown API route answers with JSON", async () => {
    const response = await request(app).get("/api/nothing-here");

    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
  });

  test("an unexpected failure is reported without its details", async () => {
    const broken = createApp({
      sessions: {
        getOrCreate() {
          throw new Error("private detail");
        },
      },
    });

    // The error is logged for the team, so keep it out of the test output.
    const logged = [];
    const originalError = console.error;
    console.error = (...args) => logged.push(args);

    let response;
    try {
      response = await request(broken).post("/api/chat").send({ message: "hello" });
    } finally {
      console.error = originalError;
    }

    assert.equal(response.status, 500);
    assert.equal(response.body.error.code, "INTERNAL");
    assert.equal(JSON.stringify(response.body).includes("private detail"), false);
    assert.equal(logged.length, 1);
  });
});

describe("cross-origin requests", () => {
  test("allows the configured origin", async () => {
    const response = await request(app).get("/api/health").set("Origin", "http://localhost:5173");

    assert.equal(response.headers["access-control-allow-origin"], "http://localhost:5173");
  });

  test("does not allow any other origin", async () => {
    const response = await request(app).get("/api/health").set("Origin", "https://example.com");

    assert.equal(response.headers["access-control-allow-origin"], undefined);
  });

  test("a preflight from the allowed origin permits only the methods the API uses", async () => {
    const response = await request(app)
      .options("/api/chat")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "POST");

    assert.equal(response.status, 204);
    assert.equal(response.headers["access-control-allow-methods"], "GET,POST,DELETE");
  });
});
