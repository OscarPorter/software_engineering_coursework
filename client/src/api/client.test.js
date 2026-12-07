import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, api, TIMEOUT_MS, UNREACHABLE_MESSAGE } from "./client.js";

const BASE = "http://localhost:4000";

/** A successful response from the server. */
const ok = (body) => ({ ok: true, status: 200, json: async () => body });

/** An error response from the server. */
const fail = (status, body) => ({ ok: false, status, json: async () => body });

/** A request that never gets an answer until it is aborted. As a browser's fetch does, one that is already aborted fails at once. */
const hang =
  () =>
  (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      const aborted = () => reject(new DOMException("Aborted", "AbortError"));
      if (signal.aborted) aborted();
      else signal.addEventListener("abort", aborted);
    });

/** Waits for the end of the test's fake clock. */
const letTimeRunOut = () => vi.advanceTimersByTimeAsync(TIMEOUT_MS);

describe("api", () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("sends a message as JSON to the chat route", async () => {
    fetchMock.mockResolvedValue(ok({ sessionId: "s1", messages: ["Hello."] }));

    const turn = await api.sendMessage({ sessionId: "s1", message: "hello" });

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/chat`,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: "s1", message: "hello" }),
      }),
    );
    expect(turn.messages).toEqual(["Hello."]);
  });

  it("opens a conversation with an empty POST", async () => {
    fetchMock.mockResolvedValue(ok({ sessionId: "s1", messages: ["Hello."] }));

    await api.startConversation();

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/conversation`,
      expect.objectContaining({ method: "POST", body: undefined }),
    );
  });

  it("ends a conversation and needs no answer", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204, json: async () => null });

    await expect(api.endConversation("s1")).resolves.toBeNull();

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/conversation/s1`,
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("keeps a session ID inside its own part of the route", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204, json: async () => null });

    await api.endConversation("not/a/normal/id");

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/conversation/not%2Fa%2Fnormal%2Fid`,
      expect.anything(),
    );
  });

  it("reports the server's own message and code", async () => {
    fetchMock.mockResolvedValue(
      fail(400, { error: { code: "MESSAGE_TOO_LONG", message: "The message is too long." } }),
    );

    const failure = await api
      .sendMessage({ sessionId: "s1", message: "x" })
      .catch((error) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure.code).toBe("MESSAGE_TOO_LONG");
    expect(failure.status).toBe(400);
    expect(failure.message).toBe("The message is too long.");
  });

  it("names a rate limit when the server answers 429", async () => {
    fetchMock.mockResolvedValue(fail(429, {}));

    const failure = await api
      .sendMessage({ sessionId: "s1", message: "x" })
      .catch((error) => error);

    expect(failure.code).toBe("RATE_LIMITED");
  });

  it("reports an unreachable server in words that are safe to show", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const failure = await api.startConversation().catch((error) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure.code).toBe("NETWORK");
    expect(failure.message).toBe(UNREACHABLE_MESSAGE);
  });

  it("gives up when the server does not answer in time", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(hang());

    const pending = api.startConversation();
    const outcome = expect(pending).rejects.toMatchObject({ code: "NETWORK" });

    await letTimeRunOut();
    await outcome;
  });

  it("reports a cancelled request as cancelled, not as a failure", async () => {
    fetchMock.mockImplementation(hang());
    const controller = new AbortController();

    const pending = api.startConversation({ signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ code: "ABORTED" });
  });

  it("does not start a request for a caller that has already given up", async () => {
    fetchMock.mockImplementation(hang());
    const controller = new AbortController();
    controller.abort();

    const pending = api.startConversation({ signal: controller.signal });
    // The request is cancelled before it leaves, not after eight seconds.
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);

    await expect(pending).rejects.toMatchObject({ code: "ABORTED" });
  });

  it("reports a fault on the server as the server's, with its status", async () => {
    fetchMock.mockResolvedValue(fail(500, {}));

    const failure = await api
      .sendMessage({ sessionId: "s1", message: "x" })
      .catch((error) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure.code).toBe("SERVER_ERROR");
    expect(failure.status).toBe(500);
    expect(failure.message).toBe("The server answered with an error (500).");
  });

  it("in a build, calls the API at the address the page came from", async () => {
    // The address is chosen when the module loads, so load it again as a build.
    vi.stubEnv("DEV", false);
    vi.resetModules();

    try {
      fetchMock.mockResolvedValue(ok({ sessionId: "s1" }));
      const { api: built } = await import("./client.js");

      await built.sendMessage({ sessionId: "s1", message: "hello" });

      expect(fetchMock).toHaveBeenCalledWith("/api/chat", expect.anything());
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});
