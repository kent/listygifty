"use client";

import { useDroppable } from "@dnd-kit/core";
import { ArrowDownToLine, Gift as GiftIcon, Plus, Search, Users } from "lucide-react";
import type { Gift, Person } from "@niftygifty/types";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import type { MatchDisplayItem } from "../match-slots";
import { CanvasCard, formatCost } from "./CanvasCard";
import type { Placing } from "./CanvasBoard";

interface CanvasTrayProps {
  columns: Person[];
  /** Each column's gifts that aren't on the board yet. */
  unplaced: Map<number, MatchDisplayItem[]>;
  /** People with gifts on this list who aren't a column yet. */
  offBoard: Array<{ person: Person; count: number }>;
  sharedGifts: Gift[];
  unassignedGifts: Gift[];
  search: string;
  onSearchChange: (value: string) => void;
  placing: Placing | null;
  pickedId: string | null;
  canAddPeople: boolean;
  describe: (item: MatchDisplayItem) => { done: boolean; statusName?: string };
  onPick: (item: MatchDisplayItem) => void;
  onOpen: (item: MatchDisplayItem) => void;
  onCombine: (target: MatchDisplayItem) => void;
  onPlaceAll: (person: Person) => void;
  onAddGift: (person: Person) => void;
  onAddPeople: (personIds: number[]) => void;
  onEditGift: (gift: Gift) => void;
}

const sectionTitle = "text-xs font-semibold uppercase tracking-wide text-muted-foreground";

function GiftRow({ gift, detail, onEdit }: { gift: Gift; detail: string; onEdit: () => void }) {
  return (
    <button
      type="button"
      onClick={onEdit}
      className="flex w-full items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-left text-sm outline-none hover:border-violet-500/60 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words font-medium text-foreground">{gift.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      {gift.cost && <span className="shrink-0 text-xs text-muted-foreground">{formatCost(parseFloat(gift.cost))}</span>}
    </button>
  );
}

/** The side panel: every gift that isn't on the board yet, grouped by who it's for. */
export function CanvasTray({
  columns,
  unplaced,
  offBoard,
  sharedGifts,
  unassignedGifts,
  search,
  onSearchChange,
  placing,
  pickedId,
  canAddPeople,
  describe,
  onPick,
  onOpen,
  onCombine,
  onPlaceAll,
  onAddGift,
  onAddPeople,
  onEditGift,
}: CanvasTrayProps) {
  const { setNodeRef, isOver } = useDroppable({ id: "tray" });
  const query = search.trim().toLowerCase();
  const matches = (name: string) => !query || name.toLowerCase().includes(query);
  const total = columns.reduce((sum, person) => sum + (unplaced.get(person.id)?.length ?? 0), 0);
  const returning = !!placing?.dragging && placing.placed;
  const columnIds = new Set(columns.map((person) => person.id));
  const shownShared = sharedGifts.filter((gift) => matches(gift.name));
  const shownUnassigned = unassignedGifts.filter((gift) => matches(gift.name));
  const anyMatch =
    shownShared.length > 0 ||
    shownUnassigned.length > 0 ||
    columns.some((person) => (unplaced.get(person.id) ?? []).some((item) => matches(item.name)));

  return (
    <aside
      ref={setNodeRef}
      aria-label="Gifts to place"
      className={cn(
        "flex w-72 shrink-0 flex-col border-r border-border bg-card transition-colors",
        returning && "bg-violet-500/10",
        returning && isOver && "ring-2 ring-inset ring-violet-600 dark:ring-violet-400"
      )}
    >
      <div className="space-y-2 border-b border-border p-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm! font-semibold text-foreground">Gifts to place</h2>
          <span className="text-sm tabular-nums text-muted-foreground">{total}</span>
        </div>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search gifts"
            aria-label="Search gifts"
            className="h-9 pl-8"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {returning
            ? "Drop here to take it off the board."
            : "Drag a gift onto a row in its person's column. Line up similar gifts across a row to keep things even."}
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-3">
        {columns.map((person) => {
          const items = unplaced.get(person.id) ?? [];
          const shown = items.filter((item) => matches(item.name));
          if (query && shown.length === 0) return null;
          return (
            <section key={person.id} aria-label={`${person.name}'s gifts to place`} className="space-y-1.5">
              <div className="flex items-center gap-1">
                <h3 className={cn(sectionTitle, "min-w-0 flex-1 truncate")}>
                  {person.name} <span className="font-normal tabular-nums">· {items.length}</span>
                </h3>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onPlaceAll(person)}
                    title={`Put all of ${person.name}'s gifts on the board`}
                    aria-label={`Place all of ${person.name}'s gifts`}
                    className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ArrowDownToLine aria-hidden className="size-3.5" />
                    Place all
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onAddGift(person)}
                  aria-label={`Add a gift for ${person.name}`}
                  title={`Add a gift for ${person.name}`}
                  className="rounded-md p-1 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus aria-hidden className="size-4" />
                </button>
              </div>
              {items.length === 0 ? (
                <p className="text-sm italic text-muted-foreground">Everything is on the board.</p>
              ) : (
                <div className="space-y-1.5 text-sm">
                  {shown.map((item) => {
                    const picked = pickedId === item.id;
                    const canCombine =
                      !!placing && !placing.dragging && !placing.placed && !picked && placing.item.personId === item.personId;
                    return (
                      <CanvasCard
                        key={item.id}
                        item={item}
                        {...describe(item)}
                        picked={picked}
                        onPick={() => onPick(item)}
                        onOpen={() => onOpen(item)}
                        action={
                          canCombine && placing
                            ? {
                                label: "Bundle",
                                ariaLabel: `Bundle ${placing.item.name} with ${item.name}`,
                                onClick: () => onCombine(item),
                              }
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}

        {offBoard.length > 0 && !query && (
          <section aria-label="People not on the board" className="space-y-1.5">
            <h3 className={sectionTitle}>Not on the board yet</h3>
            {offBoard.map(({ person, count }) => (
              <button
                key={person.id}
                type="button"
                disabled={!canAddPeople}
                onClick={() => onAddPeople([person.id])}
                aria-label={`Add ${person.name} to the board`}
                className="flex w-full items-center gap-2 rounded-lg border border-dashed border-input px-2.5 py-1.5 text-left text-sm outline-none hover:border-violet-500/60 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">{person.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {count} gift{count === 1 ? "" : "s"}
                </span>
                <Plus aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </section>
        )}

        {shownShared.length > 0 && (
          <section aria-label="Shared gifts" className="space-y-1.5">
            <h3 className={cn(sectionTitle, "flex items-center gap-1.5")}>
              <Users aria-hidden className="size-3.5" /> Shared gifts
            </h3>
            <p className="text-xs text-muted-foreground">For more than one person here, so they have no single column.</p>
            {shownShared.map((gift) => (
              <GiftRow
                key={gift.id}
                gift={gift}
                detail={gift.recipients
                  .filter((recipient) => columnIds.has(recipient.id))
                  .map((recipient) => recipient.name)
                  .join(" & ")}
                onEdit={() => onEditGift(gift)}
              />
            ))}
          </section>
        )}

        {shownUnassigned.length > 0 && (
          <section aria-label="Gifts for no one yet" className="space-y-1.5">
            <h3 className={cn(sectionTitle, "flex items-center gap-1.5")}>
              <GiftIcon aria-hidden className="size-3.5" /> No one yet
            </h3>
            <p className="text-xs text-muted-foreground">Choose who each one is for and it joins that column.</p>
            {shownUnassigned.map((gift) => (
              <GiftRow key={gift.id} gift={gift} detail="Choose who it's for" onEdit={() => onEditGift(gift)} />
            ))}
          </section>
        )}

        {query && !anyMatch && (
          <p className="text-sm text-muted-foreground">No gifts to place match &ldquo;{search.trim()}&rdquo;.</p>
        )}
      </div>
    </aside>
  );
}
