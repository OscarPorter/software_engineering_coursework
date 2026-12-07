import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import ChipRow from "./ChipRow.jsx";

describe("ChipRow", () => {
  it("offers one button for each suggestion, in order, named by its question (requirement F2)", () => {
    const chips = [
      { label: "Why straight lines?", topic: "lines", entry: "straight" },
      { label: "Tell me more", continue: true },
    ];
    render(<ChipRow chips={chips} onChoose={vi.fn()} />);

    const buttons = within(screen.getByRole("group", { name: "Suggested questions" })).getAllByRole(
      "button",
    );
    expect(buttons.map((button) => button.textContent.trim())).toEqual([
      "Why straight lines?",
      "Tell me more",
    ]);
  });

  it("hands the chosen suggestion on whole, with where it leads", () => {
    const onChoose = vi.fn();
    const chips = [{ label: "Why straight lines?", topic: "lines", entry: "straight" }];
    render(<ChipRow chips={chips} onChoose={onChoose} />);

    fireEvent.click(screen.getByRole("button", { name: "Why straight lines?" }));

    expect(onChoose).toHaveBeenCalledWith(chips[0]);
  });

  it("shows two suggestions that share a label as two buttons, and React does not complain", () => {
    // React reports two elements with one key through the console, and may then drop or repeat
    // one of them. Capture the console, so that the complaint fails the test instead of being printed.
    const complaints = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(
        <ChipRow
          chips={[
            { label: "Tell me more", topic: "lines" },
            { label: "Tell me more", topic: "jazz" },
          ]}
          onChoose={vi.fn()}
        />,
      );

      expect(screen.getAllByRole("button", { name: "Tell me more" })).toHaveLength(2);
      const aboutKeys = complaints.mock.calls.filter((call) =>
        String(call[0]).includes("same key"),
      );
      expect(aboutKeys).toHaveLength(0);
    } finally {
      complaints.mockRestore();
    }
  });

  it("shows nothing when there is nothing to suggest", () => {
    const { container } = render(<ChipRow chips={[]} onChoose={vi.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });
});
