import assert from "node:assert/strict";
import request from "supertest";
import { test } from "node:test";

import { createApp } from "../app.js";

/**
 * The graph the route serves, by topic ID. The checks pin the shape of the
 * conversation as the content holds it: which topics are leaves, which lead
 * where, and that every question's target is one of the topics. A change to
 * the content that moves the conversation must say so here.
 */

/** @returns {Promise<Map<string, { id: string, entryIds: string[], childTopicIds: string[] }>>} The graph, by topic ID. */
async function graphById() {
  const response = await request(createApp()).get("/api/graph");

  assert.equal(response.status, 200);
  return new Map(response.body.topics.map((topic) => [topic.id, topic]));
}

/** The topics a topic leads to, sorted, so that the order the content lists them in does not matter. */
const childrenOf = (topic) => [...topic.childTopicIds].sort();

test("serves one node per topic, and the server's own replies are not topics", async () => {
  const graph = await graphById();

  // The twelve topics of the content: the greeting, the tour, the eight
  // subjects, the private man, and the deflection.
  assert.equal(graph.size, 12);
  assert.ok(!graph.has("fallback"), "the fallback is Mondrian's own reply, not a topic");
  assert.ok(!graph.has("clarify"), "the clarification is Mondrian's own reply, not a topic");
});

test("every child a topic names is one of the topics", async () => {
  const graph = await graphById();

  for (const topic of graph.values()) {
    for (const childId of topic.childTopicIds) {
      assert.ok(graph.has(childId), `"${topic.id}" leads to "${childId}", which is not a topic`);
    }
  }
});

test("a topic that leads only to itself, or by plain text, is a leaf", async () => {
  const graph = await graphById();

  for (const id of ["colour", "deStijl", "greeting"]) {
    assert.deepEqual(childrenOf(graph.get(id)), [], `"${id}" should lead nowhere`);
  }
});

test("the tour reaches the seven subjects it offers, and not itself", async () => {
  const graph = await graphById();

  const children = childrenOf(graph.get("life"));
  const offered = ["deStijl", "early", "jazz", "lines", "neoPlasticism", "newYork", "victory"];

  assert.deepEqual(children, offered);
  assert.ok(!children.includes("life"), "the tour must not count as its own child");
});

test("a topic that offers its own entries leads to its other topics, not itself", async () => {
  const graph = await graphById();

  // Jazz offers its own entries ("What music do you like?"), New York, Victory
  // Boogie Woogie and the private man: itself is not among its children.
  const children = childrenOf(graph.get("jazz"));

  assert.ok(!children.includes("jazz"), "a topic must not count as its own child");
  assert.deepEqual(children, ["companions", "newYork", "victory"]);
});

test("the private man's questions lead back out into the conversation", async () => {
  const graph = await graphById();

  assert.deepEqual(childrenOf(graph.get("companions")), ["jazz", "neoPlasticism", "newYork"]);
});

test("each topic names the entries it holds", async () => {
  const graph = await graphById();

  assert.deepEqual(graph.get("victory").entryIds, ["unfinished", "opposites", "tape", "broadway"]);
  assert.deepEqual(graph.get("companions").entryIds, ["character", "marry", "alone", "friends"]);
  assert.deepEqual(graph.get("colour").entryIds, ["replies"]);
});
