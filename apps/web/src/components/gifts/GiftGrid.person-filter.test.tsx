import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Gift, GiftPersonFilter } from "@niftygifty/types";
import { makeGift, makePerson } from "@/test/gift-fixtures";
import { GiftGrid } from "./GiftGrid";

vi.mock("@/services", () => ({ giftsService: { getAll: vi.fn() } }));
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ canCreateGift: true, isPremium: true, refreshBillingStatus: vi.fn() }) }));
vi.mock("@/components/upgrade-prompt", () => ({ UpgradePrompt: () => null }));
vi.mock("./SortableGiftRow", () => ({ SortableGiftRow: () => null }));
vi.mock("./NewGiftDialog", () => ({ NewGiftDialog: () => null }));
vi.mock("./MobileGiftCard", () => ({
  MobileGiftCard: ({ gift }: { gift: Gift }) => <div data-testid="card">{gift.name}</div>,
}));
vi.mock("@/lib/analytics", () => ({ captureWebEvent: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ann = makePerson(1, "Ann");
const bob = makePerson(2, "Bob");
const initial = [
  makeGift(1, [ann]),
  makeGift(2, []),
  makeGift(3, [bob]),
  makeGift(4, [bob]),
];

function Harness({ start = initial }: { start?: Gift[] }) {
  const [gifts, setGifts] = useState(start);
  const [filter, setFilter] = useState<GiftPersonFilter>(null);
  return (
    <>
      <button onClick={() => setGifts(gifts.filter((gift) => gift.id !== 3 && gift.id !== 4))}>Drop Bob gifts</button>
      <button onClick={() => setGifts([...gifts, makeGift(5, [ann]), makeGift(6, [ann])])}>Add Ann gifts</button>
      <GiftGrid gifts={gifts} allGifts={gifts} people={[]} statuses={[]} holidays={[]} addresses={[]}
        showAddresses={false} defaultHolidayId={1} onGiftsChange={setGifts} onPeopleChange={() => {}}
        personFilter={filter} onPersonFilterChange={setFilter} />
    </>
  );
}

const cards = () => screen.getAllByTestId("card").map((card) => card.textContent);
const chip = (name: RegExp) => within(screen.getByTestId("gift-person-chips")).getByRole("button", { name });

describe("person chips on the gift list", () => {
  it("sorts the unfiltered list by person, most gifts first, with unassigned last", () => {
    render(<Harness />);
    expect(cards()).toEqual(["Gift 3", "Gift 4", "Gift 1", "Gift 2"]);
  });

  it("filters to one person, then clears when the chip is tapped again", () => {
    render(<Harness />);
    fireEvent.click(chip(/Bob/));
    expect(cards()).toEqual(["Gift 3", "Gift 4"]);
    fireEvent.click(chip(/Bob/));
    expect(cards()).toHaveLength(4);
    fireEvent.click(chip(/Ann/));
    fireEvent.click(chip(/^All/));
    expect(cards()).toHaveLength(4);
  });

  it("shows the gifts nobody is getting under No one yet", () => {
    render(<Harness />);
    fireEvent.click(chip(/No one yet/));
    expect(cards()).toEqual(["Gift 2"]);
  });

  it("recomputes counts and order as gifts change", () => {
    render(<Harness />);
    const names = () => within(screen.getByTestId("gift-person-chips")).getAllByRole("button").map((b) => b.textContent);
    expect(names()).toEqual(["All4", "BBob2", "AAnn1", "?No one yet1"]);
    fireEvent.click(screen.getByRole("button", { name: "Add Ann gifts" }));
    expect(names()).toEqual(["All6", "AAnn3", "BBob2", "?No one yet1"]);
  });

  it("falls back to everyone when the selected person has no gifts left", () => {
    render(<Harness />);
    fireEvent.click(chip(/Bob/));
    fireEvent.click(screen.getByRole("button", { name: "Drop Bob gifts" }));
    expect(cards()).toEqual(["Gift 1", "Gift 2"]);
    expect(chip(/^All/).getAttribute("aria-pressed")).toBe("true");
  });
});
