import { describe, expect, it } from "vitest";
import { MATCH_MAX_PEOPLE, MATCH_MAX_SECTIONS, type Gift, type MatchArrangement, type MatchSlot } from "@niftygifty/types";
import {
  addPeople,
  addSection,
  appendItem,
  bandAround,
  boardFromArrangement,
  boardRowCount,
  buildBoardItems,
  insertItem,
  insertRowAbove,
  insertRowBelow,
  isPlaced,
  MIN_ROWS,
  moveItem,
  movePerson,
  nextSectionRow,
  placeAll,
  pruneBoard,
  removePerson,
  removeRow,
  removeSection,
  renameSection,
  slotItem,
  SPARE_ROWS,
  unplaceItem,
  withFreshSlotIds,
  type BoardState,
} from "./match-board";
import type { MatchDisplayItem } from "./match-slots";

const JACK = 1;
const EMMA = 2;

function slot(id: number, person: number, row: number, giftId: number): MatchSlot {
  return {
    id,
    match_arrangement_id: 3,
    person_id: person,
    row_index: row,
    gift_id: giftId,
    group_key: null,
    created_at: "",
    updated_at: "",
  };
}

function item(giftId: number, person = JACK): MatchDisplayItem {
  return { id: `gift-${giftId}`, kind: "gift", personId: person, name: `Gift ${giftId}`, cost: 10, giftIds: [giftId] };
}

function board(overrides: Partial<BoardState> = {}): BoardState {
  return { personIds: [JACK, EMMA], slots: [], groupings: [], sections: [], ...overrides };
}

/** "row:gift" per person, e.g. { 1: ["0:10", "1:11"] }, with slot ids when asked. */
function layout(state: BoardState, withIds = false) {
  const out: Record<number, string[]> = {};
  [...state.slots]
    .sort((a, b) => a.row_index - b.row_index)
    .forEach((s) => {
      (out[s.person_id] ??= []).push(`${s.row_index}:${s.gift_id}${withIds ? `#${s.id}` : ""}`);
    });
  return out;
}

const sections = (state: BoardState) => state.sections.map((s) => `${s.row_index}:${s.title}`);

describe("boardFromArrangement", () => {
  it("starts empty without an arrangement", () => {
    expect(boardFromArrangement(null)).toEqual({ personIds: [], slots: [], groupings: [], sections: [] });
  });

  it("treats an arrangement from an older API as having no sections", () => {
    const arrangement = { person_ids: [JACK], slots: [], groupings: [] } as unknown as MatchArrangement;
    expect(boardFromArrangement(arrangement).sections).toEqual([]);
  });

  it("keeps column order and sorts sections by row", () => {
    const arrangement = {
      person_ids: [EMMA, JACK],
      slots: [],
      groupings: [],
      sections: [
        { id: "b", title: "From Grandma", row_index: 9 },
        { id: "a", title: "From Nana", row_index: 4 },
      ],
    } as unknown as MatchArrangement;
    const state = boardFromArrangement(arrangement);
    expect(state.personIds).toEqual([EMMA, JACK]);
    expect(sections(state)).toEqual(["4:From Nana", "9:From Grandma"]);
  });
});

describe("boardRowCount", () => {
  it("draws a minimum number of rows on an empty board", () => {
    expect(boardRowCount(board())).toBe(MIN_ROWS);
  });

  it("leaves spare rows under the last gift", () => {
    expect(boardRowCount(board({ slots: [slot(1, JACK, 20, 10)] }))).toBe(21 + SPARE_ROWS);
  });

  it("leaves spare rows under the last section", () => {
    const state = board({ sections: [{ id: "a", title: "From Nana", row_index: 15 }] });
    expect(boardRowCount(state)).toBe(16 + SPARE_ROWS);
  });

  it("ignores rows of people who are off the board", () => {
    expect(boardRowCount(board({ personIds: [JACK], slots: [slot(1, EMMA, 30, 10)] }))).toBe(MIN_ROWS);
  });
});

describe("bandAround", () => {
  const dividers = [
    { id: "a", title: "From Nana", row_index: 4 },
    { id: "b", title: "From Grandma", row_index: 8 },
  ];

  it("finds the rows between the dividers on either side", () => {
    expect(bandAround(dividers, 0)).toEqual({ start: 0, end: 4 });
    expect(bandAround(dividers, 3)).toEqual({ start: 0, end: 4 });
    expect(bandAround(dividers, 4)).toEqual({ start: 4, end: 8 });
    expect(bandAround(dividers, 7)).toEqual({ start: 4, end: 8 });
  });

  it("has no end below the last divider, or with no dividers", () => {
    expect(bandAround(dividers, 12)).toEqual({ start: 8, end: Infinity });
    expect(bandAround([], 5)).toEqual({ start: 0, end: Infinity });
  });
});

describe("insertItem", () => {
  it("puts a gift in an empty row and leaves everything else alone", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10), slot(2, EMMA, 1, 20)] });
    const next = insertItem(state, item(11), 1);
    expect(layout(next, true)).toEqual({ [JACK]: ["0:10#1", "1:11#0"], [EMMA]: ["1:20#2"] });
  });

  it("pushes the gift in that row, and the ones under it, down to the first gap", () => {
    const state = board({
      slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11), slot(3, JACK, 3, 13), slot(4, EMMA, 0, 20)],
    });
    const next = insertItem(state, item(99), 0);
    expect(layout(next)).toEqual({ [JACK]: ["0:99", "1:10", "2:11", "3:13"], [EMMA]: ["0:20"] });
  });

  it("gives moved rows a fresh id so the API never sees two slots in one row", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11), slot(3, JACK, 3, 13)] });
    const next = insertItem(state, item(99), 0);
    expect(layout(next, true)).toEqual({ [JACK]: ["0:99#0", "1:10#0", "2:11#0", "3:13#3"] });
  });

  it("never sends another gift back to the tray", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11)] });
    const next = insertItem(state, item(99), 1);
    expect(next.slots.map((s) => s.gift_id).sort()).toEqual([10, 11, 99]);
  });

  it("adds a row to a full section instead of spilling into the next one", () => {
    const state = board({
      slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11), slot(3, JACK, 2, 30), slot(4, EMMA, 2, 40)],
      sections: [{ id: "nana", title: "From Nana", row_index: 2 }],
    });
    const next = insertItem(state, item(99), 0);
    expect(layout(next)).toEqual({ [JACK]: ["0:99", "1:10", "2:11", "3:30"], [EMMA]: ["3:40"] });
    expect(sections(next)).toEqual(["3:From Nana"]);
  });

  it("uses a gap inside the section before growing it", () => {
    const state = board({
      slots: [slot(1, JACK, 0, 10), slot(2, JACK, 3, 30)],
      sections: [{ id: "nana", title: "From Nana", row_index: 3 }],
    });
    const next = insertItem(state, item(99), 0);
    expect(layout(next)).toEqual({ [JACK]: ["0:99", "1:10", "3:30"] });
    expect(sections(next)).toEqual(["3:From Nana"]);
  });

  it("moves a gift that was already on the board rather than copying it", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11)] });
    const next = insertItem(state, item(10), 1);
    expect(layout(next)).toEqual({ [JACK]: ["1:10", "2:11"] });
  });
});

describe("appendItem", () => {
  it("adds a row at the bottom of the section above and puts the gift there", () => {
    const state = board({
      slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 30), slot(3, EMMA, 1, 40)],
      sections: [{ id: "nana", title: "From Nana", row_index: 1 }],
    });
    const next = appendItem(state, item(99), 1);
    expect(layout(next)).toEqual({ [JACK]: ["0:10", "1:99", "2:30"], [EMMA]: ["2:40"] });
    expect(sections(next)).toEqual(["2:From Nana"]);
  });
});

describe("moveItem", () => {
  it("swaps two placed gifts and keeps each row's slot id", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11)] });
    expect(layout(moveItem(state, item(10), 1), true)).toEqual({ [JACK]: ["0:11#1", "1:10#2"] });
  });

  it("moves into an empty row", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10)] });
    expect(layout(moveItem(state, item(10), 4), true)).toEqual({ [JACK]: ["4:10#0"] });
  });

  it("returns the same board when the gift is dropped where it already is", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10)] });
    expect(moveItem(state, item(10), 0)).toBe(state);
  });
});

describe("unplaceItem", () => {
  it("sends the gift back to the tray and leaves the gap", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11)] });
    expect(layout(unplaceItem(state, item(10)), true)).toEqual({ [JACK]: ["1:11#2"] });
  });

  it("returns the same board for a gift that isn't placed", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10)] });
    expect(unplaceItem(state, item(99))).toBe(state);
  });
});

describe("rows", () => {
  const state = board({
    slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11), slot(3, EMMA, 1, 21), slot(4, JACK, 2, 12)],
    sections: [{ id: "nana", title: "From Nana", row_index: 2 }],
  });

  it("inserts a row above, inside the same section", () => {
    const next = insertRowAbove(state, 2);
    expect(layout(next)).toEqual({ [JACK]: ["0:10", "1:11", "3:12"], [EMMA]: ["1:21"] });
    expect(sections(next)).toEqual(["2:From Nana"]);
  });

  it("inserts a row below, inside the same section", () => {
    const next = insertRowBelow(state, 1);
    expect(layout(next)).toEqual({ [JACK]: ["0:10", "1:11", "3:12"], [EMMA]: ["1:21"] });
    expect(sections(next)).toEqual(["3:From Nana"]);
  });

  it("resets the ids of the rows it moves", () => {
    expect(layout(insertRowAbove(state, 1), true)).toEqual({
      [JACK]: ["0:10#1", "2:11#0", "3:12#0"],
      [EMMA]: ["2:21#0"],
    });
  });

  it("removes a row, sends its gifts to the tray and closes the gap", () => {
    const next = removeRow(state, 1);
    expect(layout(next)).toEqual({ [JACK]: ["0:10", "1:12"] });
    expect(sections(next)).toEqual(["1:From Nana"]);
  });

  it("removes a section along with its only row", () => {
    const two = board({
      slots: [slot(1, JACK, 3, 13)],
      sections: [
        { id: "nana", title: "From Nana", row_index: 2 },
        { id: "gran", title: "From Grandma", row_index: 3 },
      ],
    });
    const next = removeRow(two, 2);
    expect(sections(next)).toEqual(["2:From Grandma"]);
    expect(layout(next)).toEqual({ [JACK]: ["2:13"] });
  });

  it("keeps a section when one of its several rows is removed", () => {
    const next = removeRow(state, 2);
    expect(sections(next)).toEqual(["2:From Nana"]);
    expect(layout(next)).toEqual({ [JACK]: ["0:10", "1:11"], [EMMA]: ["1:21"] });
  });
});

describe("placeAll", () => {
  it("fills the person's free rows from the top", () => {
    const state = board({ slots: [slot(1, JACK, 1, 11), slot(2, EMMA, 0, 20)] });
    const next = placeAll(state, [item(30), item(31), item(32)]);
    expect(layout(next)).toEqual({ [JACK]: ["0:30", "1:11", "2:31", "3:32"], [EMMA]: ["0:20"] });
  });

  it("grows the top section rather than filling the sections under it", () => {
    const state = board({
      slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 40)],
      sections: [{ id: "nana", title: "From Nana", row_index: 1 }],
    });
    const next = placeAll(state, [item(30), item(31)]);
    expect(layout(next)).toEqual({ [JACK]: ["0:10", "1:30", "2:31", "3:40"] });
    expect(sections(next)).toEqual(["3:From Nana"]);
  });
});

describe("people", () => {
  it("adds people at the end, once each", () => {
    expect(addPeople(board(), [5, EMMA, 5, 6]).personIds).toEqual([JACK, EMMA, 5, 6]);
  });

  it("returns the same board when nobody new is added", () => {
    const state = board();
    expect(addPeople(state, [JACK])).toBe(state);
  });

  it("stops at the most people a board can hold", () => {
    const next = addPeople(board({ personIds: [] }), Array.from({ length: MATCH_MAX_PEOPLE + 5 }, (_, i) => i + 1));
    expect(next.personIds).toHaveLength(MATCH_MAX_PEOPLE);
  });

  it("removes a column and its rows, but keeps its bundles", () => {
    const state = board({
      slots: [slot(1, JACK, 0, 10), slot(2, EMMA, 0, 20)],
      groupings: [{ id: "g", label: "Bundle", person_id: JACK, gift_ids: [11, 12] }],
    });
    const next = removePerson(state, JACK);
    expect(next.personIds).toEqual([EMMA]);
    expect(layout(next)).toEqual({ [EMMA]: ["0:20"] });
    expect(next.groupings).toHaveLength(1);
  });

  it("moves a column left or right, and not past the ends", () => {
    const state = board({ personIds: [JACK, EMMA, 3] });
    expect(movePerson(state, 3, -1).personIds).toEqual([JACK, 3, EMMA]);
    expect(movePerson(state, JACK, 1).personIds).toEqual([EMMA, JACK, 3]);
    expect(movePerson(state, JACK, -1)).toBe(state);
    expect(movePerson(state, 3, 1)).toBe(state);
  });
});

describe("sections", () => {
  it("adds a section in row order with a trimmed title", () => {
    const state = addSection(board({ sections: [{ id: "b", title: "From Grandma", row_index: 9 }] }), 4, "a", "  From Nana ");
    expect(sections(state)).toEqual(["4:From Nana", "9:From Grandma"]);
  });

  it("won't put two sections on one row", () => {
    const state = board({ sections: [{ id: "a", title: "From Nana", row_index: 4 }] });
    expect(addSection(state, 4, "b", "From Grandma")).toBe(state);
  });

  it("stops at the most sections a board can hold", () => {
    const full = board({
      sections: Array.from({ length: MATCH_MAX_SECTIONS }, (_, i) => ({ id: `s${i}`, title: "", row_index: i })),
    });
    expect(addSection(full, 99, "extra")).toBe(full);
  });

  it("renames and removes a section", () => {
    const state = board({ sections: [{ id: "a", title: "From Nana", row_index: 4 }] });
    expect(sections(renameSection(state, "a", "From Nana and Papa"))).toEqual(["4:From Nana and Papa"]);
    expect(renameSection(state, "a", "From Nana")).toBe(state);
    expect(removeSection(state, "a").sections).toEqual([]);
    expect(removeSection(state, "missing")).toBe(state);
  });

  it("starts the next section under everything on the board", () => {
    expect(nextSectionRow(board())).toBe(0);
    expect(nextSectionRow(board({ slots: [slot(1, JACK, 6, 10)] }))).toBe(7);
    expect(
      nextSectionRow(board({ slots: [slot(1, JACK, 2, 10)], sections: [{ id: "a", title: "", row_index: 5 }] }))
    ).toBe(6);
  });
});

describe("withFreshSlotIds", () => {
  it("clears every slot id and nothing else", () => {
    const state = board({ slots: [slot(7, JACK, 0, 10), slot(8, EMMA, 2, 20)] });
    expect(layout(withFreshSlotIds(state), true)).toEqual({ [JACK]: ["0:10#0"], [EMMA]: ["2:20#0"] });
  });
});

describe("buildBoardItems", () => {
  const person = (id: number) => ({ id, name: `Person ${id}` });
  const gift = (id: number, recipients: number[], cost: string | null = "10.00") =>
    ({ id, name: `Gift ${id}`, cost, recipients: recipients.map(person), givers: [] }) as unknown as Gift;

  const gifts = [
    gift(10, [JACK]),
    gift(11, [JACK]),
    gift(12, [JACK]),
    gift(20, [EMMA]),
    gift(30, [JACK, EMMA]),
    gift(40, []),
    gift(50, [9]),
    gift(51, [9]),
    gift(60, [JACK, 9]),
  ];

  const state = board({
    slots: [slot(1, JACK, 0, 10)],
    groupings: [{ id: "g", label: "", person_id: JACK, gift_ids: [11, 12] }],
  });
  const items = buildBoardItems(state, gifts);

  it("lists a person's bundles first, then gifts that are only for them", () => {
    expect(items.itemsByPerson.get(JACK)?.map((i) => i.id)).toEqual(["group-g", "gift-10", "gift-60"]);
    expect(items.itemsByPerson.get(EMMA)?.map((i) => i.id)).toEqual(["gift-20"]);
  });

  it("names an unnamed bundle after its gifts and adds up their cost", () => {
    const bundle = items.itemsById.get("group-g");
    expect(bundle?.name).toBe("Gift 11 + Gift 12");
    expect(bundle?.cost).toBe(20);
  });

  it("keeps gifts for two people on the board out of the columns", () => {
    expect(items.sharedGifts.map((g) => g.id)).toEqual([30]);
  });

  it("lists gifts with no recipient", () => {
    expect(items.unassignedGifts.map((g) => g.id)).toEqual([40]);
  });

  it("counts the gifts of people who are off the board", () => {
    expect([...items.offBoardCounts]).toEqual([[9, 3]]);
  });

  it("knows which items are placed", () => {
    expect(isPlaced(state, items.itemsById.get("gift-10")!)).toBe(true);
    expect(isPlaced(state, items.itemsById.get("gift-60")!)).toBe(false);
  });

  it("still shows a placed gift after it becomes shared", () => {
    const giftsById = new Map(gifts.map((g) => [g.id, g]));
    const shared = slotItem(slot(5, EMMA, 3, 30), items, state.groupings, giftsById);
    expect(shared).toMatchObject({ id: "gift-30", personId: EMMA, name: "Gift 30" });
  });

  it("shows a placed bundle and returns nothing for a deleted gift", () => {
    const giftsById = new Map(gifts.map((g) => [g.id, g]));
    const bundleSlot = { ...slot(6, JACK, 4, 0), gift_id: null, group_key: "g" };
    expect(slotItem(bundleSlot, items, state.groupings, giftsById)?.id).toBe("group-g");
    expect(slotItem(slot(7, JACK, 5, 999), items, state.groupings, giftsById)).toBeNull();
  });
});

describe("pruneBoard", () => {
  const giftFor = (id: number, ...people: number[]) =>
    ({ id, recipients: people.map((person) => ({ id: person })) }) as unknown as Gift;
  const bundleSlot = (id: number, person: number, row: number, key: string): MatchSlot => ({
    ...slot(id, person, row, 0),
    gift_id: null,
    group_key: key,
  });

  it("returns the same board when every placed gift still belongs where it is", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10), slot(2, EMMA, 0, 20)] });
    expect(pruneBoard(state, [giftFor(10, JACK), giftFor(20, EMMA)])).toBe(state);
  });

  it("drops a gift that was deleted", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11)] });
    expect(layout(pruneBoard(state, [giftFor(11, JACK)]))).toEqual({ [JACK]: ["1:11"] });
  });

  it("drops a gift that now goes to someone else, and leaves the gap", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10), slot(2, JACK, 1, 11)] });
    expect(layout(pruneBoard(state, [giftFor(10, EMMA), giftFor(11, JACK)]))).toEqual({ [JACK]: ["1:11"] });
  });

  it("keeps a gift that gained a second recipient", () => {
    const state = board({ slots: [slot(1, JACK, 0, 10)] });
    expect(pruneBoard(state, [giftFor(10, JACK, EMMA)])).toBe(state);
  });

  it("drops a bundle that no longer exists and keeps one that does", () => {
    const state = board({
      slots: [bundleSlot(1, JACK, 0, "kept"), bundleSlot(2, JACK, 1, "gone")],
      groupings: [{ id: "kept", label: "", person_id: JACK, gift_ids: [10, 11] }],
    });
    expect(pruneBoard(state, []).slots.map((s) => s.group_key)).toEqual(["kept"]);
  });
});
