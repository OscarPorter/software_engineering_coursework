import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, expect } from "vitest";
import * as axeMatchers from "vitest-axe/matchers";

// Teaches the test runner to understand the accessibility checker's results.
expect.extend(axeMatchers);

// Unmount what the previous test rendered, and undo what it left on the page.
afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.motion;
  window.localStorage.clear();
});
