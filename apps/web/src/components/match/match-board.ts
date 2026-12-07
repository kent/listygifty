import {
  MATCH_MAX_PEOPLE,
  MATCH_MAX_SECTIONS,
  MATCH_SECTION_TITLE_MAX_LENGTH,
  type Gift,
  type MatchArrangement,
  type MatchGrouping,
  type MatchSection,
  type MatchSlot,
} from "@niftygifty/types";
import { contentOf, giftItem, groupItem, placeItem, slotAt, slotHolds, type MatchDisplayItem } from "./match-slots";

/**
 * Everything the matching canvas saves. A column per person, in `personIds`
 * order; a row per `row_index`; sections are titled dividers above a row.
 *
 * A slot's id belongs to its person and row. Whenever a slot changes row here
 * its id is reset to 0, so the API deletes the old row and makes a new one
 * instead of colliding with a neighbour that hasn't moved yet.
 */
export type BoardState = {
  personIds: number[];
  slots: MatchSlot[];
  groupings: MatchGrouping[];
  sections: MatchSection[];
};

export const MIN_ROWS = 10;
export const SPARE_ROWS = 4;

export function boardFromArrangement(arrangement: MatchArrangement | null): BoardState {
  return {
    personIds: arrangement?.person_ids ?? [],
    slots: arrangement?.slots ?? [],
    groupings: arrangement?.groupings ?? [],
    sections: sortSections(arrangement?.sections ?? []),
  };
}

function sortSections(sections: MatchSection[]): MatchSection[] {
  return [...sections].sort((a, b) => a.row_index - b.row_index);
}

/**
 * Drops rows the gift list no longer backs: a gift that was deleted or is now
 * for someone else, or a bundle that was split. Those gifts show up in the tray
 * again, under whoever they are for now.
 */
export function pruneBoard(state: BoardState, gifts: Gift[]): BoardState {
  const recipients = new Map(gifts.map((g) => [g.id, new Set(g.recipients.map((r) => r.id))]));
  const groupOwner = new Map(state.groupings.map((g) => [g.id, g.person_id]));
  const slots = state.slots.filter((s) =>
    s.group_key ? groupOwner.get(s.group_key) === s.person_id : !!recipients.get(s.gift_id ?? 0)?.has(s.person_id)
  );
  return slots.length === state.slots.length ? state : { ...state, slots };
}

/** Old snapshots hold slot ids the API may have since deleted or reused, so save them as new rows. */
export function withFreshSlotIds(state: BoardState): BoardState {
  return { ...state, slots: state.slots.map((s) => ({ ...s, id: 0 })) };
}

function onBoard(state: BoardState): MatchSlot[] {
  const people = new Set(state.personIds);
  return state.slots.filter((s) => people.has(s.person_id));
}

/** Rows to draw: every used row, every section, and a few spare rows to drop into. */
export function boardRowCount(state: BoardState): number {
  const lastSlot = Math.max(-1, ...onBoard(state).map((s) => s.row_index));
  const lastSection = Math.max(-1, ...state.sections.map((s) => s.row_index));
  return Math.max(MIN_ROWS, Math.max(lastSlot, lastSection) + 1 + SPARE_ROWS);
}

/** The rows `[start, end)` between the dividers around `row`. The last band has no end. */
export function bandAround(sections: MatchSection[], row: number): { start: number; end: number } {
  let start = 0;
  let end = Infinity;
  for (const section of sortSections(sections)) {
    if (section.row_index <= row) start = section.row_index;
    else {
      end = section.row_index;
      break;
    }
  }
  return { start, end };
}

function moveRow(slot: MatchSlot, by: number): MatchSlot {
  return { ...slot, id: 0, row_index: slot.row_index + by };
}

/**
 * Opens an empty row at `row` across every column. Sections from `sectionsFrom`
 * down move with it, so the caller decides which side of a divider the new row
 * lands on.
 */
function openRow(state: BoardState, row: number, sectionsFrom: number): BoardState {
  return {
    ...state,
    slots: state.slots.map((s) => (s.row_index >= row ? moveRow(s, 1) : s)),
    sections: state.sections.map((s) => (s.row_index >= sectionsFrom ? { ...s, row_index: s.row_index + 1 } : s)),
  };
}

/** A new empty row above `row`, in the same section as `row`. */
export function insertRowAbove(state: BoardState, row: number): BoardState {
  return openRow(state, row, row + 1);
}

/** A new empty row below `row`, in the same section as `row`. */
export function insertRowBelow(state: BoardState, row: number): BoardState {
  return openRow(state, row + 1, row + 1);
}

/**
 * Deletes `row` across every column. Gifts in it go back to the tray. A section
 * whose only row this was goes with it.
 */
export function removeRow(state: BoardState, row: number): BoardState {
  const { start, end } = bandAround(state.sections, row);
  const emptiesBand = end - start === 1;
  return {
    ...state,
    slots: state.slots
      .filter((s) => s.row_index !== row)
      .map((s) => (s.row_index > row ? moveRow(s, -1) : s)),
    sections: state.sections
      .filter((s) => !(emptiesBand && s.row_index === row))
      .map((s) => (s.row_index > row ? { ...s, row_index: s.row_index - 1 } : s)),
  };
}

function withoutItem(state: BoardState, item: MatchDisplayItem): BoardState {
  const slots = state.slots.filter((s) => !slotHolds(s, item));
  return slots.length === state.slots.length ? state : { ...state, slots };
}

/** Sends a placed gift back to the tray. */
export function unplaceItem(state: BoardState, item: MatchDisplayItem): BoardState {
  return withoutItem(state, item);
}

/**
 * Drops a gift from the tray on a row of its person's column. Nothing leaves
 * the board: a gift already in that row, and the ones under it, move down one
 * until they reach an empty row. If the section is full it gets a new row.
 */
export function insertItem(state: BoardState, item: MatchDisplayItem, row: number): BoardState {
  let next = withoutItem(state, item);
  const filled = () => new Set(next.slots.filter((s) => s.person_id === item.personId).map((s) => s.row_index));

  if (filled().has(row)) {
    const { end } = bandAround(next.sections, row);
    const taken = filled();
    let gap = row + 1;
    while (gap < end && taken.has(gap)) gap += 1;
    if (gap === end) next = openRow(next, end, end);
    next = {
      ...next,
      slots: next.slots.map((s) =>
        s.person_id === item.personId && s.row_index >= row && s.row_index < gap ? moveRow(s, 1) : s
      ),
    };
  }

  return { ...next, slots: [...next.slots, slotAt(item.personId, row, contentOf(item))] };
}

/** Adds a row at the bottom of the section that ends just above `row`, and puts the gift in it. */
export function appendItem(state: BoardState, item: MatchDisplayItem, row: number): BoardState {
  const next = openRow(withoutItem(state, item), row, row);
  return { ...next, slots: [...next.slots, slotAt(item.personId, row, contentOf(item))] };
}

/** Moves a gift that is already on the board. A filled row swaps with the row it came from. */
export function moveItem(state: BoardState, item: MatchDisplayItem, row: number): BoardState {
  const slots = placeItem(state.slots, item, row);
  return slots === state.slots ? state : { ...state, slots };
}

/** Puts every gift in `items` (all for one person) into that person's first free rows of the top section. */
export function placeAll(state: BoardState, items: MatchDisplayItem[]): BoardState {
  let next = state;
  for (const item of items) {
    const taken = new Set(next.slots.filter((s) => s.person_id === item.personId).map((s) => s.row_index));
    const { end } = bandAround(next.sections, 0);
    let row = 0;
    while (row < end && taken.has(row)) row += 1;
    next = row === end ? appendItem(next, item, row) : insertItem(next, item, row);
  }
  return next;
}

export function addPeople(state: BoardState, personIds: number[]): BoardState {
  const room = MATCH_MAX_PEOPLE - state.personIds.length;
  const added = [...new Set(personIds)].filter((id) => !state.personIds.includes(id)).slice(0, Math.max(0, room));
  return added.length ? { ...state, personIds: [...state.personIds, ...added] } : state;
}

/** Takes a column off the board. Its gifts go back to the tray; its bundles are kept for next time. */
export function removePerson(state: BoardState, personId: number): BoardState {
  if (!state.personIds.includes(personId)) return state;
  return {
    ...state,
    personIds: state.personIds.filter((id) => id !== personId),
    slots: state.slots.filter((s) => s.person_id !== personId),
  };
}

export function movePerson(state: BoardState, personId: number, by: -1 | 1): BoardState {
  const from = state.personIds.indexOf(personId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= state.personIds.length) return state;
  const personIds = [...state.personIds];
  [personIds[from], personIds[to]] = [personIds[to], personIds[from]];
  return { ...state, personIds };
}

export function canAddSection(state: BoardState, row: number): boolean {
  return state.sections.length < MATCH_MAX_SECTIONS && !state.sections.some((s) => s.row_index === row);
}

export function addSection(state: BoardState, row: number, id: string, title = ""): BoardState {
  if (!canAddSection(state, row)) return state;
  return { ...state, sections: sortSections([...state.sections, { id, title: cleanTitle(title), row_index: row }]) };
}

export function renameSection(state: BoardState, id: string, title: string): BoardState {
  const next = cleanTitle(title);
  const section = state.sections.find((s) => s.id === id);
  if (!section || section.title === next) return state;
  return { ...state, sections: state.sections.map((s) => (s.id === id ? { ...s, title: next } : s)) };
}

export function removeSection(state: BoardState, id: string): BoardState {
  const sections = state.sections.filter((s) => s.id !== id);
  return sections.length === state.sections.length ? state : { ...state, sections };
}

function cleanTitle(title: string): string {
  return title.trim().slice(0, MATCH_SECTION_TITLE_MAX_LENGTH);
}

/** The first row after everything on the board, where a new section can start. */
export function nextSectionRow(state: BoardState): number {
  const lastSlot = Math.max(-1, ...onBoard(state).map((s) => s.row_index));
  const lastSection = Math.max(-1, ...state.sections.map((s) => s.row_index));
  return Math.max(lastSlot, lastSection) + 1;
}

export type BoardItems = {
  /** Each board person's bundles and single-recipient gifts, placed or not. */
  itemsByPerson: Map<number, MatchDisplayItem[]>;
  itemsById: Map<string, MatchDisplayItem>;
  /** Gifts for two or more people on the board. They have no single column. */
  sharedGifts: Gift[];
  /** Gifts with no recipient yet. */
  unassignedGifts: Gift[];
  /** How many gifts each person off the board has on this list. */
  offBoardCounts: Map<number, number>;
};

export function buildBoardItems(state: BoardState, gifts: Gift[]): BoardItems {
  const people = new Set(state.personIds);
  const giftsById = new Map(gifts.map((g) => [g.id, g]));
  const giftsByPerson = new Map<number, Gift[]>(state.personIds.map((id) => [id, []]));
  const sharedGifts: Gift[] = [];
  const unassignedGifts: Gift[] = [];
  const offBoardCounts = new Map<number, number>();

  for (const gift of gifts) {
    const recipients = gift.recipients.map((r) => r.id);
    const columns = recipients.filter((id) => people.has(id));
    if (recipients.length === 0) unassignedGifts.push(gift);
    else if (columns.length >= 2) sharedGifts.push(gift);
    else if (columns.length === 1) giftsByPerson.get(columns[0])?.push(gift);
    for (const id of recipients) {
      if (!people.has(id)) offBoardCounts.set(id, (offBoardCounts.get(id) ?? 0) + 1);
    }
  }

  const itemsByPerson = new Map<number, MatchDisplayItem[]>();
  const itemsById = new Map<string, MatchDisplayItem>();
  for (const personId of state.personIds) {
    const groups = state.groupings.filter((g) => g.person_id === personId);
    const grouped = new Set(groups.flatMap((g) => g.gift_ids));
    const items = [
      ...groups.map((g) => groupItem(g, personId, giftsById)),
      ...(giftsByPerson.get(personId) ?? []).filter((g) => !grouped.has(g.id)).map((g) => giftItem(g, personId)),
    ];
    itemsByPerson.set(personId, items);
    items.forEach((item) => itemsById.set(item.id, item));
  }

  return { itemsByPerson, itemsById, sharedGifts, unassignedGifts, offBoardCounts };
}

/** The item in a slot, even when the gift has since become shared or left its bundle. */
export function slotItem(
  slot: MatchSlot,
  items: BoardItems,
  groupings: MatchGrouping[],
  giftsById: Map<number, Gift>
): MatchDisplayItem | null {
  if (slot.group_key) {
    const known = items.itemsById.get(`group-${slot.group_key}`);
    if (known) return known;
    const grouping = groupings.find((g) => g.id === slot.group_key);
    return grouping ? groupItem(grouping, slot.person_id, giftsById) : null;
  }
  if (slot.gift_id) {
    const known = items.itemsById.get(`gift-${slot.gift_id}`);
    if (known && known.personId === slot.person_id) return known;
    const gift = giftsById.get(slot.gift_id);
    return gift ? giftItem(gift, slot.person_id) : null;
  }
  return null;
}

export function isPlaced(state: BoardState, item: MatchDisplayItem): boolean {
  return state.personIds.includes(item.personId) && state.slots.some((s) => slotHolds(s, item));
}
