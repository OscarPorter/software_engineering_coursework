import { describe, expect, it } from "vitest";
import layouts from "./layouts.json";

/** A preset describes a three-by-three grid. */
const TRACK_COUNT = 3;

/** Eight coloured cells surround the ninth cell, which is the chat panel. */
const SURROUNDING_CELLS = 8;

/** Colour codes a preset may use. The interface maps each letter to a colour. */
const KNOWN_COLOURS = ["w", "r", "b", "y", "g", "k"];

/**
 * Splits a CSS grid track list such as "1fr 5fr 1.4fr" into its flex factors.
 *
 * @param {string} tracks - Space-separated flex track sizes.
 * @returns {number[]} The flex factors, in order.
 */
function flexSizes(tracks) {
  return tracks
    .trim()
    .split(/\s+/)
    .map((track) => Number.parseFloat(track));
}

/**
 * Calculates the relative area of every cell in a preset, from its track sizes.
 * Areas are flex factors multiplied together, which is enough to compare cells.
 *
 * @param {{ cols: string, rows: string }} layout - A layout preset.
 * @returns {{ chatPanel: number, surrounding: number[] }} The area of the chat panel and of each surrounding cell.
 */
function cellAreas(layout) {
  const columns = flexSizes(layout.cols);
  const rows = flexSizes(layout.rows);
  const surrounding = [];

  rows.forEach((row, rowIndex) => {
    columns.forEach((column, columnIndex) => {
      const isChatPanel = rowIndex === 1 && columnIndex === 1;
      if (!isChatPanel) surrounding.push(row * column);
    });
  });

  return { chatPanel: rows[1] * columns[1], surrounding };
}

describe("layout presets", () => {
  const presets = Object.entries(layouts);

  it.each(presets)("'%s' describes a three-by-three grid", (name, layout) => {
    expect(flexSizes(layout.cols), `${name} columns`).toHaveLength(TRACK_COUNT);
    expect(flexSizes(layout.rows), `${name} rows`).toHaveLength(TRACK_COUNT);
    expect(layout.cells, `${name} cells`).toHaveLength(SURROUNDING_CELLS);
  });

  it.each(presets)("'%s' only uses colours the interface knows", (name, layout) => {
    for (const cell of layout.cells) {
      expect(KNOWN_COLOURS, `${name} uses '${cell}'`).toContain(cell);
    }
  });

  it.each(presets)(
    "'%s' keeps the chat panel the largest cell (requirement N7)",
    (name, layout) => {
      const { chatPanel, surrounding } = cellAreas(layout);

      for (const area of surrounding) {
        expect(chatPanel, `${name} chat panel area`).toBeGreaterThan(area);
      }
    },
  );

  it("has the composition the page shows before any topic has named one", () => {
    // Everything that names a composition the page does not have shows this one
    // instead, so it must be there.
    expect(layouts).toHaveProperty("home");
  });
});
