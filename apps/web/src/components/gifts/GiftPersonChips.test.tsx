import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { buildGiftPersonChips } from "@niftygifty/types";
import { darkOnlyClasses } from "@/test/dark-only";
import { makeGift, makePerson } from "@/test/gift-fixtures";
import { GiftPersonChips } from "./GiftPersonChips";

const ann = makePerson(1, "Ann Lee");
const bob = makePerson(2, "Bob");
const gifts = [
  makeGift(1, [bob], "10"),
  makeGift(2, [bob], "30"),
  makeGift(3, [ann], "20"),
  makeGift(4, []),
];

function renderChips(selected: Parameters<typeof GiftPersonChips>[0]["selected"] = null, onSelect = vi.fn()) {
  return {
    onSelect,
    ...render(
      <GiftPersonChips chips={buildGiftPersonChips(gifts)} totalCount={gifts.length} selected={selected} onSelect={onSelect} />
    ),
  };
}

describe("GiftPersonChips", () => {
  it("lists All first, then people most gifts first, then No one yet", () => {
    renderChips();
    const labels = screen.getAllByRole("button").map((button) => button.textContent);
    expect(labels).toEqual(["All4", "BBob2", "ALAnn Lee1", "?No one yet1"]);
  });

  it("selects a person on tap and clears when the same chip is tapped again", () => {
    const { onSelect, rerender } = renderChips();
    fireEvent.click(screen.getByRole("button", { name: /Bob/ }));
    expect(onSelect).toHaveBeenLastCalledWith(2);

    rerender(<GiftPersonChips chips={buildGiftPersonChips(gifts)} totalCount={4} selected={2} onSelect={onSelect} />);
    expect(screen.getByRole("button", { name: /Bob/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Bob/ }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("clears from the All chip", () => {
    const { onSelect } = renderChips(2);
    fireEvent.click(screen.getByRole("button", { name: /^All/ }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("selects the unassigned chip", () => {
    const { onSelect } = renderChips();
    fireEvent.click(screen.getByRole("button", { name: /No one yet/ }));
    expect(onSelect).toHaveBeenLastCalledWith("none");
  });

  it("shows the count, total and price range for the selected person", () => {
    renderChips(2);
    expect(screen.getByRole("status").textContent).toBe("Bob: 2 gifts · $40.00 total · $10.00-$30.00 each");
  });

  it("shows only the count when nothing has a price", () => {
    renderChips("none");
    expect(screen.getByRole("status").textContent).toBe("No one yet: 1 gift");
  });

  it("keeps every chip at least 44px tall and readable in the light theme", () => {
    const { container } = renderChips();
    screen.getAllByRole("button").forEach((button) => expect(button.className).toContain("min-h-11"));
    expect(darkOnlyClasses(container)).toEqual([]);
  });
});
