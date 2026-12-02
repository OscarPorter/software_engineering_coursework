import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";

import { createApp } from "../app.js";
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
