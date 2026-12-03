import { describe, expect, it } from "vitest";
import type { MatchGrouping, MatchSlot } from "@niftygifty/types";
import { combineItems, placeItem, toSlotPayload, type MatchDisplayItem } from "./match-slots";

const ALEX = 7;

function slot(id: number, row: number, content: { gift?: number; group?: string }): MatchSlot {
  return {
    id,
    match_arrangement_id: 3,
    person_id: ALEX,
    row_index: row,
    gift_id: content.gift ?? null,
    group_key: content.group ?? null,
    created_at: "",
    updated_at: "",
  };
}

function gift(id: number, name = `Gift ${id}`): MatchDisplayItem {
  return { id: `gift-${id}`, kind: "gift", personId: ALEX, name, cost: 10, giftIds: [id] };
}

function group(id: string, giftIds: number[], name = id): MatchDisplayItem {
  return { id: `group-${id}`, kind: "group", groupId: id, personId: ALEX, name, cost: 20, giftIds };
}

const rows = (slots: MatchSlot[]) =>
  slots
    .map((s) => ({ row: s.row_index, gift: s.gift_id, group: s.group_key, id: s.id }))
    .sort((a, b) => a.row - b.row);

describe("placeItem", () => {
  it("puts a pool gift in an empty row", () => {
    const next = placeItem([slot(1, 0, { gift: 2 })], gift(10), 1);
    expect(rows(next)).toEqual([
      { row: 0, gift: 2, group: null, id: 1 },
      { row: 1, gift: 10, group: null, id: 0 },
    ]);
  });

  it("replaces what a full row holds instead of merging with it", () => {
    const next = placeItem([slot(1, 0, { gift: 2 })], gift(10), 0);
    expect(rows(next)).toEqual([{ row: 0, gift: 10, group: null, id: 1 }]);
  });

  it("swaps two placed items", () => {
    const next = placeItem([slot(1, 0, { gift: 2 }), slot(2, 1, { group: "g" })], gift(2), 1);
    expect(rows(next)).toEqual([
      { row: 0, gift: null, group: "g", id: 1 },
      { row: 1, gift: 2, group: null, id: 2 },
    ]);
  });

  it("moves a placed item to an empty row", () => {
    const next = placeItem([slot(1, 0, { gift: 2 })], gift(2), 2);
    expect(rows(next)).toEqual([{ row: 2, gift: 2, group: null, id: 0 }]);
  });

  it("leaves everything alone when an item is dropped back on its own row", () => {
    const slots = [slot(1, 0, { gift: 2 })];
    expect(placeItem(slots, gift(2), 0)).toBe(slots);
  });

  it("never touches another person's column", () => {
    const sams = { ...slot(5, 0, { gift: 3 }), person_id: 8 };
    const next = placeItem([sams], gift(10), 0);
    expect(next).toContainEqual(sams);
    expect(next).toHaveLength(2);
  });
});

describe("combineItems", () => {
  it("bundles two gifts into a new group that keeps the target's row", () => {
    const next = combineItems([slot(1, 0, { gift: 2 })], [], gift(10, "Scarf"), gift(2, "Lego"), "new");
    expect(next.groupings).toEqual([{ id: "new", label: "Lego + Scarf", person_id: ALEX, gift_ids: [2, 10] }]);
    expect(rows(next.slots)).toEqual([{ row: 0, gift: null, group: "new", id: 1 }]);
  });

  it("adds a gift to an existing group without a duplicate", () => {
    const groupings: MatchGrouping[] = [{ id: "g", label: "Bundle", person_id: ALEX, gift_ids: [5, 6] }];
    const next = combineItems([], groupings, gift(10), group("g", [5, 6]), "unused");
    expect(next.groupings).toEqual([{ id: "g", label: "Bundle", person_id: ALEX, gift_ids: [5, 6, 10] }]);
  });

  it("folds a group into a gift and drops the emptied group and its row", () => {
    const groupings: MatchGrouping[] = [{ id: "old", label: "Old", person_id: ALEX, gift_ids: [5, 6] }];
    const next = combineItems([slot(1, 1, { group: "old" })], groupings, group("old", [5, 6], "Old"), gift(2, "Lego"), "new");
    expect(next.groupings).toEqual([{ id: "new", label: "Lego + Old", person_id: ALEX, gift_ids: [2, 5, 6] }]);
    expect(next.slots).toEqual([]);
  });
});

describe("toSlotPayload", () => {
  it("leaves out ids for rows the server hasn't saved yet", () => {
    expect(toSlotPayload([slot(0, 1, { gift: 10 }), slot(4, 0, { group: "g" })])).toEqual([
      { id: undefined, person_id: ALEX, gift_id: 10, group_key: null, row_index: 1 },
      { id: 4, person_id: ALEX, gift_id: null, group_key: "g", row_index: 0 },
    ]);
  });
});
