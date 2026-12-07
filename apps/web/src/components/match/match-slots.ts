import type { Gift, MatchGrouping, MatchSlot, UpdateMatchArrangementRequest } from "@niftygifty/types";

export type MatchDisplayItem = {
  id: string; // dnd id (gift-<id> or group-<id>)
  kind: "gift" | "group";
  personId: number;
  name: string;
  cost: number;
  giftIds: number[];
  groupId?: string;
};

export function giftCost(gift: Gift | undefined) {
  return gift?.cost ? parseFloat(gift.cost) : 0;
}

export function giftItem(gift: Gift, personId: number): MatchDisplayItem {
  return { id: `gift-${gift.id}`, kind: "gift", personId, name: gift.name, cost: giftCost(gift), giftIds: [gift.id] };
}

export function groupItem(group: MatchGrouping, personId: number, giftsById: Map<number, Gift>): MatchDisplayItem {
  const members = group.gift_ids.map((id) => giftsById.get(id)).filter((g): g is Gift => !!g);
  return {
    id: `group-${group.id}`,
    groupId: group.id,
    kind: "group",
    personId,
    name: group.label || members.map((g) => g.name).join(" + "),
    cost: members.reduce((sum, g) => sum + giftCost(g), 0),
    giftIds: group.gift_ids,
  };
}

type SlotContent = Pick<MatchSlot, "gift_id" | "group_key">;

export function contentOf(item: MatchDisplayItem): SlotContent {
  return item.kind === "gift"
    ? { gift_id: item.giftIds[0], group_key: null }
    : { gift_id: null, group_key: item.groupId ?? null };
}

export function slotHolds(slot: MatchSlot, item: MatchDisplayItem): boolean {
  if (slot.person_id !== item.personId) return false;
  return item.kind === "gift" ? slot.gift_id === item.giftIds[0] : slot.group_key === item.groupId;
}

export function slotAt(personId: number, rowIndex: number, content: SlotContent, existing?: MatchSlot): MatchSlot {
  if (existing) return { ...existing, ...content };
  const now = new Date().toISOString();
  return {
    id: 0,
    match_arrangement_id: 0,
    person_id: personId,
    row_index: rowIndex,
    ...content,
    created_at: now,
    updated_at: now,
  };
}

/**
 * Puts an item in a row of its own person's column. A row that already holds
 * something swaps with the item's old row, or sends its contents back to the
 * pool when the item came from the pool. Nothing is ever merged.
 */
export function placeItem(slots: MatchSlot[], item: MatchDisplayItem, rowIndex: number): MatchSlot[] {
  const source = slots.find((s) => slotHolds(s, item));
  const target = slots.find((s) => s.person_id === item.personId && s.row_index === rowIndex);
  if (source && source === target) return slots;

  const next = slots.filter((s) => s !== source && s !== target);
  if (source && target) next.push({ ...source, gift_id: target.gift_id, group_key: target.group_key });
  next.push(slotAt(item.personId, rowIndex, contentOf(item), target));
  return next;
}

/**
 * Bundles `item` into `target` (both for the same person). A gift target becomes
 * a new group with id `newGroupId`; a group target takes the item's gifts. The
 * target keeps its row if it had one, and the item leaves any row it was in.
 */
export function combineItems(
  slots: MatchSlot[],
  groupings: MatchGrouping[],
  item: MatchDisplayItem,
  target: MatchDisplayItem,
  newGroupId: string
): { slots: MatchSlot[]; groupings: MatchGrouping[] } {
  const groupId = target.kind === "group" && target.groupId ? target.groupId : newGroupId;
  const moved = new Set(item.giftIds);

  const withTarget =
    groupId === newGroupId
      ? [
          ...groupings,
          {
            id: groupId,
            label: `${target.name} + ${item.name}`,
            person_id: target.personId,
            gift_ids: [...target.giftIds, ...item.giftIds],
          },
        ]
      : groupings.map((g) =>
          g.id === groupId ? { ...g, gift_ids: [...g.gift_ids.filter((id) => !moved.has(id)), ...item.giftIds] } : g
        );

  const nextGroupings = withTarget
    .map((g) =>
      g.id === groupId || g.person_id !== target.personId
        ? g
        : { ...g, gift_ids: g.gift_ids.filter((id) => !moved.has(id)) }
    )
    .filter((g) => g.gift_ids.length > 0);

  const remaining = new Set(nextGroupings.map((g) => g.id));
  const nextSlots = slots
    .filter((s) => !slotHolds(s, item) && !(s.group_key && !remaining.has(s.group_key)))
    .map((s) => (target.kind === "gift" && slotHolds(s, target) ? { ...s, gift_id: null, group_key: groupId } : s));

  return { slots: nextSlots, groupings: nextGroupings };
}

export function toSlotPayload(slots: MatchSlot[]): NonNullable<UpdateMatchArrangementRequest["match_arrangement"]["slots"]> {
  return slots.map((s) => ({
    id: s.id || undefined,
    person_id: s.person_id,
    gift_id: s.gift_id,
    group_key: s.group_key,
    row_index: s.row_index,
  }));
}
