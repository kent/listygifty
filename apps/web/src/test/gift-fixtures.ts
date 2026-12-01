import type { Gift, Person } from "@niftygifty/types";

export function makePerson(id: number, name: string): Person {
  return { id, name } as Person;
}

export function makeGift(id: number, recipients: Person[], cost: string | null = null, position = id): Gift {
  return {
    id,
    name: `Gift ${id}`,
    cost,
    position,
    holiday_id: 1,
    gift_status_id: 1,
    recipients,
    givers: [],
  } as unknown as Gift;
}
