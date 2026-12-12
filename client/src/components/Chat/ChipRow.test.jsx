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
  describe("grayed suggestions", () => {
    const chips = [
      { label: "Why only primary colours?", topic: "colour" },
      { label: "What is De Stijl?", topic: "deStijl" },
    ];
    const isChipGrayed = (chip) => chip.topic === "colour";

    it("grays the suggestions the page says lead somewhere already heard, and only those", () => {
      render(<ChipRow chips={chips} onChoose={vi.fn()} isChipGrayed={isChipGrayed} />);

      expect(screen.getByRole("button", { name: /Why only primary colours\?/ })).toHaveClass("chip--grayed");
      expect(screen.getByRole("button", { name: "What is De Stijl?" })).not.toHaveClass("chip--grayed");
    });

    it("keeps a grayed suggestion a button that can be chosen", () => {
      const onChoose = vi.fn();
      render(<ChipRow chips={chips} onChoose={onChoose} isChipGrayed={isChipGrayed} />);
      const grayed = screen.getByRole("button", { name: /Why only primary colours\?/ });

      expect(grayed).toBeEnabled();
      fireEvent.click(grayed);
      expect(onChoose).toHaveBeenCalledWith(chips[0]);
    });

    it("tells assistive technology that a grayed suggestion was already heard, not by colour alone", () => {
      render(<ChipRow chips={chips} onChoose={vi.fn()} isChipGrayed={isChipGrayed} />);

      expect(screen.getByRole("button", { name: "Why only primary colours? (already heard)" })).toBeInTheDocument();
    });

    it("grays nothing when the page does not say", () => {
      render(<ChipRow chips={chips} onChoose={vi.fn()} />);

      for (const button of screen.getAllByRole("button")) expect(button).not.toHaveClass("chip--grayed");
    });
  });
});
