import { describe, expect, it } from "vitest";
import {
  buildGiftPersonChips,
  filterGiftsByPerson,
  formatGiftPersonSummary,
  getPersonInitials,
  resolveGiftPersonFilter,
  sortGiftsByPerson,
} from "@niftygifty/types";
import { makeGift, makePerson } from "@/test/gift-fixtures";

const ann = makePerson(1, "Ann");
const bob = makePerson(2, "Bob");
const cy = makePerson(3, "Cy");

describe("buildGiftPersonChips", () => {
  it("sorts by gift count descending, then by name, with No one yet last even when largest", () => {
    const chips = buildGiftPersonChips([
      makeGift(1, []), makeGift(2, []), makeGift(3, []),
      makeGift(4, [cy]), makeGift(5, [bob]), makeGift(6, [ann]), makeGift(7, [ann]),
    ]);
    expect(chips.map((chip) => [chip.name, chip.count])).toEqual([
      ["Ann", 2], ["Bob", 1], ["Cy", 1], ["No one yet", 3],
    ]);
  });

  it("counts a gift for each of its recipients once", () => {
    const chips = buildGiftPersonChips([makeGift(1, [ann, bob, ann])]);
    expect(chips.map((chip) => [chip.name, chip.count])).toEqual([["Ann", 1], ["Bob", 1]]);
  });

  it("omits No one yet when every gift has someone", () => {
    expect(buildGiftPersonChips([makeGift(1, [ann])]).map((chip) => chip.key)).toEqual([1]);
  });

  it("totals only the prices that are set", () => {
    const [chip] = buildGiftPersonChips([makeGift(1, [ann], "$1,000.50"), makeGift(2, [ann], "20"), makeGift(3, [ann])]);
    expect(chip).toMatchObject({ count: 3, totalCost: 1020.5, pricedGiftCount: 2, minCost: 20, maxCost: 1000.5 });
  });
});

describe("filtering and sorting", () => {
  const gifts = [makeGift(1, []), makeGift(2, [ann]), makeGift(3, [bob]), makeGift(4, [bob, ann]), makeGift(5, [bob])];

  it("filters by person, by unassigned, and not at all for null", () => {
    expect(filterGiftsByPerson(gifts, 2).map((g) => g.id)).toEqual([3, 4, 5]);
    expect(filterGiftsByPerson(gifts, "none").map((g) => g.id)).toEqual([1]);
    expect(filterGiftsByPerson(gifts, null)).toBe(gifts);
  });

  it("orders gifts by their top person, keeping list order within a person", () => {
    const chips = buildGiftPersonChips(gifts);
    expect(sortGiftsByPerson(gifts, chips).map((g) => g.id)).toEqual([3, 4, 5, 2, 1]);
  });

  it("resolves a person with no gifts left to everyone", () => {
    const chips = buildGiftPersonChips(gifts);
    expect(resolveGiftPersonFilter(chips, 2)).toBe(2);
    expect(resolveGiftPersonFilter(chips, 99)).toBeNull();
    expect(resolveGiftPersonFilter(chips, "none")).toBe("none");
    expect(resolveGiftPersonFilter(buildGiftPersonChips([makeGift(1, [ann])]), "none")).toBeNull();
  });
});

describe("labels", () => {
  const money = (value: number) => `$${value}`;

  it("builds initials", () => {
    expect(getPersonInitials("mary jane watson")).toBe("MW");
    expect(getPersonInitials("Bob")).toBe("B");
    expect(getPersonInitials("  ")).toBe("?");
  });

  it("describes count, total and range", () => {
    const [chip] = buildGiftPersonChips([makeGift(1, [ann], "10"), makeGift(2, [ann], "30")]);
    expect(formatGiftPersonSummary(chip, money)).toBe("2 gifts · $40 total · $10-$30 each");
  });

  it("drops the range when prices match and the price when none is set", () => {
    const [same] = buildGiftPersonChips([makeGift(1, [ann], "10"), makeGift(2, [ann], "10")]);
    expect(formatGiftPersonSummary(same, money)).toBe("2 gifts · $20 total");
    const [none] = buildGiftPersonChips([makeGift(1, [ann])]);
    expect(formatGiftPersonSummary(none, money)).toBe("1 gift");
  });
});
