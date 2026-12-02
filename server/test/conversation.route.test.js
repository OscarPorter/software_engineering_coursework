import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import request from "supertest";

import { createApp } from "../app.js";
import { createSessionStore } from "../sessions.js";

let app;

beforeEach(() => {
  app = createApp({ sessions: createSessionStore() });
});

/** Opens a new conversation. */
function open() {
  return request(app).post("/api/conversation");
}

describe("POST /api/conversation", () => {
  test("opens a conversation with a greeting, a layout and chips", async () => {
    const response = await open();

    assert.equal(response.status, 201);
    assert.equal(typeof response.body.sessionId, "string");
    assert.equal(response.body.topic, "greeting");
    assert.equal(response.body.entry, "replies");
    assert.ok(response.body.messages.length > 0);
    assert.equal(response.body.layout, "home");
    assert.ok(response.body.chips.length >= 3);
    assert.equal(response.body.match.via, "intent");
  });

  test("the opening offers the tour after the greeting's own suggestions", async () => {
    const response = await open();
    const chips = response.body.chips;
    const tour = chips.at(-1);

    assert.deepEqual(
      chips.slice(0, -1).map((chip) => chip.label),
      [
        "Why only primary colours?",
        "What is De Stijl?",
        "Tell me about New York",
        "Where did you begin?",
      ],
    );
    assert.deepEqual(tour, {
      label: "Take me through your life, from the beginning",
      topic: "life",
    });
  });

  test("choosing it starts the tour", async () => {
    const opening = await open();
    const tour = opening.body.chips.at(-1);

    const reply = await request(app)
      .post("/api/chat")
      .send({
        sessionId: opening.body.sessionId,
        message: tour.label,
        intent: { topic: tour.topic },
      });

    assert.equal(reply.status, 200);
    assert.equal(reply.body.topic, "life");
    assert.equal(reply.body.entry, "beginnings");
  });

  test("gives each new conversation its own session ID", async () => {
    const first = await open();
    const second = await open();

    assert.notEqual(first.body.sessionId, second.body.sessionId);
  });

  test("a conversation continues from its opening", async () => {
    const opening = await open();

    const reply = await request(app)
      .post("/api/chat")
      .send({ sessionId: opening.body.sessionId, message: "Why only primary colours?" });

    assert.equal(reply.status, 200);
    assert.equal(reply.body.sessionId, opening.body.sessionId);
    assert.equal(reply.body.topic, "colour");
  });
});

describe("DELETE /api/conversation/:id", () => {
  test("ends a conversation", async () => {
    const opening = await open();

    const ended = await request(app).delete(`/api/conversation/${opening.body.sessionId}`);
    assert.equal(ended.status, 204);

    // The old ID no longer refers to a conversation, so a message starts a new one.
    const reply = await request(app)
      .post("/api/chat")
      .send({ sessionId: opening.body.sessionId, message: "Why only primary colours?" });

    assert.equal(reply.status, 200);
    assert.notEqual(reply.body.sessionId, opening.body.sessionId);
  });

  test("ending a conversation that does not exist is harmless", async () => {
    const response = await request(app).delete("/api/conversation/no-such-id");

    assert.equal(response.status, 204);
  });
});
