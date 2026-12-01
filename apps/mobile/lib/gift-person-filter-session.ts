import type { GiftPersonFilter } from "@niftygifty/types";

// Lives as long as the app process, so it is forgotten on a cold start by design.
const choiceByList = new Map<number, GiftPersonFilter>();

export function getSessionPersonFilter(listId: number): GiftPersonFilter {
  return choiceByList.get(listId) ?? null;
}

export function setSessionPersonFilter(listId: number, filter: GiftPersonFilter): void {
  if (filter === null) {
    choiceByList.delete(listId);
  } else {
    choiceByList.set(listId, filter);
  }
}
