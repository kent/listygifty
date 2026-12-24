"use client";

import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  UNASSIGNED_PERSON_FILTER,
  buildGiftPersonChips,
  filterGiftsByPerson,
  formatGiftPersonSummary,
  type Gift,
  type GiftPersonChip,
  type GiftStatus,
} from "@niftygifty/types";
import { useGiftListMutations } from "@/hooks/use-gift-list-mutations";
import { cn } from "@/lib/utils";
import { DeleteGiftDialog } from "./DeleteGiftDialog";

interface GiftAdvancedViewProps {
  /** Every gift on the list. This view has no filters of its own. */
  gifts: Gift[];
  statuses: GiftStatus[];
  holidayId: number;
  onGiftsChange: (gifts: Gift[]) => void;
}

interface GiftGroup {
  chip: GiftPersonChip;
  name: string;
  gifts: Gift[];
}

export const UNCATEGORIZED_LABEL = "Uncategorized";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const formatMoney = (value: number) => money.format(value);
const nameList = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

/**
 * One group per person, by name, then Uncategorized for gifts with no
 * recipient. A gift for several people is listed under each of them. The order
 * never depends on counts or statuses, so rows stay put while you click.
 */
export function groupGiftsByPerson(gifts: Gift[]): GiftGroup[] {
  const ordered = [...gifts].sort((left, right) => left.position - right.position || left.id - right.id);
  const chips = buildGiftPersonChips(ordered);
  const people = chips
    .filter((chip) => chip.key !== UNASSIGNED_PERSON_FILTER)
    .sort((left, right) => left.name.localeCompare(right.name) || Number(left.key) - Number(right.key));
  const uncategorized = chips.filter((chip) => chip.key === UNASSIGNED_PERSON_FILTER);

  return [...people, ...uncategorized].map((chip) => ({
    chip,
    name: chip.key === UNASSIGNED_PERSON_FILTER ? UNCATEGORIZED_LABEL : chip.name,
    gifts: filterGiftsByPerson(ordered, chip.key),
  }));
}

const STATUS_CLASS =
  "inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-medium transition-colors md:min-h-8 md:text-xs " +
  "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const STATUS_IDLE_CLASS = "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground";
const STATUS_ACTIVE_CLASS = "border-primary bg-primary text-primary-foreground";

export function GiftAdvancedView({ gifts, statuses, holidayId, onGiftsChange }: GiftAdvancedViewProps) {
  const [pendingDeleteGift, setPendingDeleteGift] = useState<Gift | null>(null);
  const { updateGift, deleteGift } = useGiftListMutations({ gifts, statuses, holidayId, onGiftsChange });

  const groups = useMemo(() => groupGiftsByPerson(gifts), [gifts]);
  const orderedStatuses = useMemo(
    () => [...statuses].sort((left, right) => left.position - right.position || left.id - right.id),
    [statuses]
  );

  if (groups.length === 0) {
    return (
      <div className="rounded-lg border border-border/50 bg-card/50 p-8 text-center">
        <p className="text-muted-foreground">No gifts on this list yet. Add one from the Gifts tab.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Every gift, grouped by who it is for. Click a status to set it.
      </p>

      {groups.map((group) => {
        const headingId = `advanced-group-${group.chip.key}`;
        return (
          <section
            key={group.chip.key}
            aria-labelledby={headingId}
            className="overflow-hidden rounded-lg border border-border/50 bg-card/50 backdrop-blur-sm"
          >
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/50 bg-muted/30 px-4 py-3">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-[11px] font-semibold text-foreground"
              >
                {group.chip.initials}
              </span>
              <h2 id={headingId} className="text-base font-semibold text-foreground">
                {group.name}
              </h2>
              <span className="text-sm text-muted-foreground">
                {formatGiftPersonSummary(group.chip, formatMoney)}
              </span>
            </header>

            <ul className="divide-y divide-border/50">
              {group.gifts.map((gift) => {
                const giftLabel = gift.name || "untitled gift";
                const others = gift.recipients.filter((person) => person.id !== group.chip.key);
                const details = [
                  gift.cost ? formatMoney(Number(gift.cost)) : null,
                  others.length > 0 ? `Also for ${nameList.format(others.map((person) => person.name))}` : null,
                ].filter(Boolean);

                return (
                  <li
                    key={gift.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto_auto]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{gift.name || "Untitled gift"}</p>
                      {details.length > 0 && (
                        <p className="truncate text-sm text-muted-foreground">{details.join(" · ")}</p>
                      )}
                    </div>

                    <div
                      role="group"
                      aria-label={`Status of ${giftLabel}`}
                      className="col-span-2 row-start-2 flex flex-wrap gap-1.5 md:col-span-1 md:row-start-auto md:justify-end"
                    >
                      {orderedStatuses.map((status) => {
                        const isCurrent = status.id === gift.gift_status_id;
                        return (
                          <button
                            key={status.id}
                            type="button"
                            aria-pressed={isCurrent}
                            onClick={() => {
                              if (!isCurrent) {
                                updateGift(gift.id, { gift_status_id: status.id }, { source: "advanced_view" });
                              }
                            }}
                            className={cn(STATUS_CLASS, isCurrent ? STATUS_ACTIVE_CLASS : STATUS_IDLE_CLASS)}
                          >
                            {status.name}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      aria-label={`Delete ${giftLabel}`}
                      onClick={() => setPendingDeleteGift(gift)}
                      className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 focus-visible:ring-[3px] focus-visible:ring-ring/50 md:h-8 md:w-8"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <DeleteGiftDialog
        gift={pendingDeleteGift}
        onCancel={() => setPendingDeleteGift(null)}
        onConfirm={(gift) => {
          setPendingDeleteGift(null);
          deleteGift(gift.id);
        }}
      />
    </div>
  );
}
