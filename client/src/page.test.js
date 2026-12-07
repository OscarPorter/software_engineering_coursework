import { describe, expect, it } from "vitest";

import page from "../index.html?raw";

/**
 * The page itself, as the document the tests run in never shows it. The tests
 * render components into a bare document, so what is written in `index.html`
 * for a visitor is checked by reading it.
 */
describe("the page", () => {
  it("says which English it is written in, so that assistive technology picks the right voice", () => {
    expect(page).toContain('<html lang="en-GB">');
  });

  it("tells a visitor whose browser does not run scripts what to do", () => {
    expect(page).toContain("<noscript>");
    expect(page).toContain("This conversation needs JavaScript.");
  });

  it("has an icon, so that the browser does not ask for one that is not there", () => {
    expect(page).toContain('rel="icon"');
    expect(page).toContain('href="/favicon.svg"');
  });
});
