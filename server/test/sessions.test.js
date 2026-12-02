import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { createSessionStore } from "../sessions.js";

const TIMEOUT_MS = 1000;

/** A clock that the test moves by hand. */
function createClock() {
  let now = 1_000_000;
  return {
    now: () => now,
    /** @param {number} ms */
    advance: (ms) => {
      now += ms;
    },
  };
}

/** A store with the test clock and a one-second timeout. */
function createStore(options = {}) {
  const clock = createClock();
  const store = createSessionStore({ idleTimeoutMs: TIMEOUT_MS, now: clock.now, ...options });
  return { store, clock };
}

describe("session store", () => {
  test("creates conversations with different IDs", () => {
    const { store } = createStore();

    const first = store.create();
    const second = store.create();

    assert.notEqual(first.id, second.id);
    assert.equal(store.size(), 2);
  });

  test("a new conversation has said nothing", () => {
    const session = createStore().store.create();

    assert.deepEqual(session.lastReply, {});
  });

  test("returns the same conversation for its ID", () => {
    const { store } = createStore();

    const session = store.create();

    assert.equal(store.get(session.id), session);
  });

  test("getOrCreate continues a conversation that exists and starts one otherwise", () => {
    const { store } = createStore();

    const session = store.create();

    assert.equal(store.getOrCreate(session.id), session);
    assert.notEqual(store.getOrCreate("no-such-id").id, session.id);
    assert.notEqual(store.getOrCreate(undefined).id, session.id);
  });

  test("a conversation is kept until the idle timeout", () => {
    const { store, clock } = createStore();

    const session = store.create();
    clock.advance(TIMEOUT_MS - 1);

    assert.ok(store.get(session.id));
  });

  test("a conversation expires after the idle timeout", () => {
    const { store, clock } = createStore();

    const session = store.create();
    clock.advance(TIMEOUT_MS + 1);

    assert.equal(store.get(session.id), undefined);
  });

  test("using a conversation keeps it alive", () => {
    const { store, clock } = createStore();

    const session = store.create();
    clock.advance(TIMEOUT_MS - 1);
    assert.ok(store.get(session.id));

    clock.advance(TIMEOUT_MS - 1);
    assert.ok(store.get(session.id));
  });

  test("an expired ID starts a new conversation rather than failing", () => {
    const { store, clock } = createStore();

    const session = store.create();
    clock.advance(TIMEOUT_MS + 1);

    assert.notEqual(store.getOrCreate(session.id).id, session.id);
  });

  test("never holds more conversations than its cap", () => {
    const { store } = createStore({ maxSessions: 3 });

    const sessions = [store.create(), store.create(), store.create(), store.create()];

    assert.equal(store.size(), 3);
    // The first conversation was the least recently used, so it made room.
    assert.equal(store.get(sessions[0].id), undefined);
    assert.ok(store.get(sessions[3].id));
  });

  test("drops expired conversations when a new one is created", () => {
    const { store, clock } = createStore();

    store.create();
    clock.advance(TIMEOUT_MS + 1);
    store.create();

    assert.equal(store.size(), 1);
  });

  test("remove deletes a conversation", () => {
    const { store } = createStore();

    const session = store.create();

    assert.equal(store.remove(session.id), true);
    assert.equal(store.remove(session.id), false);
    assert.equal(store.size(), 0);
  });
});
