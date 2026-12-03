import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";

import { createApp } from "../app.js";
import { createSessionStore } from "../sessions.js";

/** What a browser sends when it opens a page. */
const ACCEPTS_HTML = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

/** What a browser sends when it fetches a script. */
const ACCEPTS_ANYTHING = "*/*";

/**
 * A stand-in for `client/dist`, made by the test: a page, a built script, and
 * a file outside the build that must never be served.
 */
let root;
let build;
let app;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mondrian-frontend-"));
  build = join(root, "dist");
  mkdirSync(join(build, "assets"), { recursive: true });
  writeFileSync(join(build, "index.html"), "<!doctype html><title>The page</title>");
  writeFileSync(join(build, "assets", "app.js"), "console.log('built');");
  writeFileSync(join(root, "outside.txt"), "NOT PART OF THE BUILD");

  app = createApp({ sessions: createSessionStore(), clientDirectory: build });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("the built frontend", () => {
  test("the root serves the page", async () => {
    const response = await request(app).get("/").set("Accept", ACCEPTS_HTML);

    assert.equal(response.status, 200);
    assert.match(response.headers["content-type"], /text\/html/);
    assert.match(response.text, /The page/);
  });

  test("a built file is served as itself", async () => {
    const response = await request(app).get("/assets/app.js");

    assert.equal(response.status, 200);
    assert.match(response.headers["content-type"], /javascript/);
    assert.equal(response.text, "console.log('built');");
  });

  test("an address a browser opens gets the page, whatever its path", async () => {
    const response = await request(app).get("/nothing-here").set("Accept", ACCEPTS_HTML);

    assert.equal(response.status, 200);
    assert.match(response.text, /The page/);
  });

  test("a missing script is an error, and is not masked by the page", async () => {
    const response = await request(app).get("/assets/missing.js").set("Accept", ACCEPTS_ANYTHING);

    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
  });

  test("a path that climbs out of the build serves nothing from outside it", async () => {
    for (const accept of [ACCEPTS_HTML, ACCEPTS_ANYTHING]) {
      const response = await request(app)
        .get("/assets/..%2F..%2Foutside.txt")
        .set("Accept", accept);

      assert.equal(
        response.text.includes("NOT PART OF THE BUILD"),
        false,
        `a file outside the build was served to a request accepting ${accept}`,
      );
    }
  });

  test("an unknown address under the API is an error, and never the page", async () => {
    const response = await request(app).get("/api/nothing-here").set("Accept", ACCEPTS_HTML);

    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
  });

  test("the API answers beside the page", async () => {
    const response = await request(app).post("/api/chat").send({ message: "hello" });

    assert.equal(response.status, 200);
    assert.equal(typeof response.body.sessionId, "string");
  });
});

describe("without a build", () => {
  test("no page is served unless a directory is given", async () => {
    const response = await request(createApp()).get("/").set("Accept", ACCEPTS_HTML);

    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
  });

  test("an empty folder is not a build", async () => {
    const empty = join(root, "empty");
    mkdirSync(empty);
    const bare = createApp({ sessions: createSessionStore(), clientDirectory: empty });

    const response = await request(bare).get("/").set("Accept", ACCEPTS_HTML);

    assert.equal(response.status, 404);
  });

  test("the API still answers", async () => {
    const bare = createApp({
      sessions: createSessionStore(),
      clientDirectory: join(root, "never-built"),
    });

    const response = await request(bare).post("/api/chat").send({ message: "hello" });

    assert.equal(response.status, 200);
  });
});
