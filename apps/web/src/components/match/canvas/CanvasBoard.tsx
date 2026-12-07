"use client";

import type { CSSProperties, ReactNode, Ref } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpToLine,
  Minus,
  MoreHorizontal,
  Plus,
  Rows3,
  Trash2,
  UserMinus,
  X,
} from "lucide-react";
import { MATCH_SECTION_TITLE_MAX_LENGTH, type MatchSection, type Person } from "@niftygifty/types";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { MatchDisplayItem } from "../match-slots";
import { CanvasCard, formatCost } from "./CanvasCard";

export type DropTarget = { kind: "row" | "append"; row: number };

/** The gift being dragged, or picked up to place with clicks. */
export interface Placing {
  item: MatchDisplayItem;
  /** It is already on the board, so dropping it on a filled row swaps. */
  placed: boolean;
  dragging: boolean;
  /** The row under the pointer while dragging. */
  target: DropTarget | null;
}

export const BASE_FONT_PX = 14;

interface CanvasBoardProps {
  boardRef: Ref<HTMLDivElement>;
  headerRef: Ref<HTMLDivElement>;
  zoom: number;
  columns: Person[];
  rowCount: number;
  sections: MatchSection[];
  /** Placed items by `${personId}:${row}`. */
  cellItems: Map<string, MatchDisplayItem>;
  totals: Map<number, { count: number; value: number }>;
  placing: Placing | null;
  pickedId: string | null;
  describe: (item: MatchDisplayItem) => { done: boolean; statusName?: string };
  canAddSection: (row: number) => boolean;
  /** The "Add person" control, shown as the last column. */
  addPerson: ReactNode;
  onPick: (item: MatchDisplayItem) => void;
  onOpen: (item: MatchDisplayItem) => void;
  onPlace: (target: DropTarget) => void;
  onAddGift: (person: Person, row?: number) => void;
  onMovePerson: (personId: number, by: -1 | 1) => void;
  onRemovePerson: (personId: number) => void;
  onInsertRowAbove: (row: number) => void;
  onInsertRowBelow: (row: number) => void;
  onRemoveRow: (row: number) => void;
  onAddSection: (row: number) => void;
  onRenameSection: (id: string, title: string) => void;
  onRemoveSection: (id: string) => void;
}

const rowClass = "col-span-full grid grid-cols-subgrid";
const gutterClass =
  "sticky left-0 z-10 flex items-stretch justify-center border-b border-r border-border bg-muted text-muted-foreground";

function BoardRow({ row, children }: { row: number; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: `row:${row}` });
  return (
    <div ref={setNodeRef} className={rowClass}>
      {children}
    </div>
  );
}

/** A slim row at the bottom of a section. Dropping here gives the section a new row. */
function AppendRow({ row, children }: { row: number; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: `append:${row}` });
  return (
    <div ref={setNodeRef} className={rowClass}>
      {children}
    </div>
  );
}

function SectionHeader({
  section,
  onRename,
  onRemove,
}: {
  section: MatchSection;
  onRename: (title: string) => void;
  onRemove: () => void;
}) {
  return (
    <div className="col-span-full border-b border-fuchsia-600/30 bg-fuchsia-500/10">
      <div className="sticky left-0 flex w-fit items-center gap-[0.4em] px-[0.6em] py-[0.35em]">
        <Rows3 aria-hidden className="size-[1em] shrink-0 text-fuchsia-700 dark:text-fuchsia-400" />
        <input
          // Remount when the saved title changes (an undo, say) so the field shows it.
          key={section.title}
          defaultValue={section.title}
          maxLength={MATCH_SECTION_TITLE_MAX_LENGTH}
          placeholder="Name this section"
          aria-label="Section name"
          onBlur={(event) => onRename(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              event.currentTarget.value = section.title;
              event.currentTarget.blur();
            }
          }}
          className="w-[16em] max-w-[26em] min-w-[9em] rounded-[0.3em] bg-transparent supports-[field-sizing:content]:w-auto supports-[field-sizing:content]:[field-sizing:content] px-[0.3em] text-[1em] font-semibold text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove the ${section.title || "unnamed"} section divider`}
          title="Remove this divider. The rows stay."
          className="rounded-[0.3em] p-[0.15em] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden className="size-[1em]" />
        </button>
      </div>
    </div>
  );
}

export function CanvasBoard({
  boardRef,
  headerRef,
  zoom,
  columns,
  rowCount,
  sections,
  cellItems,
  totals,
  placing,
  pickedId,
  describe,
  canAddSection,
  addPerson,
  onPick,
  onOpen,
  onPlace,
  onAddGift,
  onMovePerson,
  onRemovePerson,
  onInsertRowAbove,
  onInsertRowBelow,
  onRemoveRow,
  onAddSection,
  onRenameSection,
  onRemoveSection,
}: CanvasBoardProps) {
  const sectionAt = new Map(sections.map((s) => [s.row_index, s]));
  const style: CSSProperties = {
    fontSize: `${BASE_FONT_PX * zoom}px`,
    gridTemplateColumns: `2.75em repeat(${columns.length}, 15em) 11em`,
  };
  const ownerId = placing?.item.personId;
  const isTarget = (personId: number, kind: DropTarget["kind"], row: number) =>
    !!placing && personId === ownerId && placing.target?.kind === kind && placing.target.row === row;

  const rows = Array.from({ length: rowCount }, (_, row) => {
    const parts: ReactNode[] = [];
    const section = sectionAt.get(row);

    if (section && row > 0) {
      parts.push(
        <AppendRow key={`append-${row}`} row={row}>
          <div className={cn(gutterClass, "items-center")}>
            <Plus aria-hidden className="size-[0.8em] opacity-60" />
          </div>
          {columns.map((person) => {
            const own = person.id === ownerId;
            const target = isTarget(person.id, "append", row);
            return (
              <div
                key={person.id}
                className={cn(
                  "h-[1.5em] border-b border-r border-dashed border-border/70 p-[0.15em]",
                  own && "bg-violet-500/10",
                  target && "bg-violet-500/30 ring-2 ring-inset ring-violet-600 dark:ring-violet-400"
                )}
              >
                {own && placing && !placing.dragging && (
                  <button
                    type="button"
                    onClick={() => onPlace({ kind: "append", row })}
                    data-pan-through
                    aria-label={`Put ${placing.item.name} in a new row at the end of this section`}
                    className="flex h-full w-full items-center justify-center rounded-[0.3em] text-[0.75em] font-medium text-violet-800 outline-none hover:bg-violet-500/20 focus-visible:ring-2 focus-visible:ring-ring dark:text-violet-300"
                  >
                    New row
                  </button>
                )}
              </div>
            );
          })}
          <div className="border-b border-border/70" />
        </AppendRow>
      );
    }

    if (section) {
      parts.push(
        <SectionHeader
          key={`section-${section.id}`}
          section={section}
          onRename={(title) => onRenameSection(section.id, title)}
          onRemove={() => onRemoveSection(section.id)}
        />
      );
    }

    const rowHasGifts = columns.some((person) => cellItems.has(`${person.id}:${row}`));
    parts.push(
      <BoardRow key={`row-${row}`} row={row}>
        <div className={gutterClass}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Row ${row + 1} options`}
                className="flex w-full items-center justify-center text-[0.8em] tabular-nums outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                {row + 1}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="right">
              <DropdownMenuItem onSelect={() => onInsertRowAbove(row)}>
                <ArrowUpToLine /> Insert a row above
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onInsertRowBelow(row)}>
                <ArrowDownToLine /> Insert a row below
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!canAddSection(row)} onSelect={() => onAddSection(row)}>
                <Rows3 /> Start a section here
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onRemoveRow(row)}>
                <Trash2 /> {rowHasGifts ? "Delete row and send its gifts to the tray" : "Delete row"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {columns.map((person) => {
          const item = cellItems.get(`${person.id}:${row}`);
          const own = person.id === ownerId;
          const target = isTarget(person.id, "row", row);
          const others = !!placing && !own;
          const isPlacingItem = !!placing && item?.id === placing.item.id;
          const canClickPlace = !!placing && own && !placing.dragging && !isPlacingItem;

          return (
            <div
              key={person.id}
              className={cn(
                "min-h-[2.7em] border-b border-r border-border/70 p-[0.2em] transition-colors",
                own && "bg-violet-500/10",
                target && "bg-violet-500/30 ring-2 ring-inset ring-violet-600 dark:ring-violet-400"
              )}
            >
              {item ? (
                <CanvasCard
                  item={item}
                  {...describe(item)}
                  picked={pickedId === item.id}
                  dimmed={others}
                  onPick={() => onPick(item)}
                  onOpen={() => onOpen(item)}
                  action={
                    canClickPlace && placing
                      ? {
                          label: placing.placed ? "Swap" : "Insert",
                          ariaLabel: placing.placed
                            ? `Swap ${placing.item.name} with ${item.name}`
                            : `Put ${placing.item.name} here and move ${item.name} down`,
                          onClick: () => onPlace({ kind: "row", row }),
                        }
                      : undefined
                  }
                />
              ) : canClickPlace && placing ? (
                <button
                  type="button"
                  onClick={() => onPlace({ kind: "row", row })}
                  data-pan-through
                  aria-label={`Put ${placing.item.name} in row ${row + 1}`}
                  className="flex h-full min-h-[2.2em] w-full items-center justify-center rounded-[0.5em] border border-dashed border-violet-600/60 text-[0.85em] font-medium text-violet-800 outline-none hover:bg-violet-500/20 focus-visible:ring-2 focus-visible:ring-ring dark:text-violet-300"
                >
                  Put here
                </button>
              ) : placing ? null : (
                <button
                  type="button"
                  onClick={() => onAddGift(person, row)}
                  data-pan-through
                  aria-label={`Add a gift for ${person.name} in row ${row + 1}`}
                  className="group/add flex h-full min-h-[2.2em] w-full items-center justify-center rounded-[0.5em] text-muted-foreground outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus aria-hidden className="size-[1em] opacity-0 group-hover/add:opacity-70 group-focus-visible/add:opacity-70" />
                </button>
              )}
            </div>
          );
        })}
        <div className="border-b border-border/70" />
      </BoardRow>
    );
    return parts;
  }).flat();

  return (
    <div
      ref={boardRef}
      style={style}
      className="grid w-max rounded-[0.6em] border border-border bg-card shadow-sm"
    >
      <div ref={headerRef} className={cn(rowClass, "sticky top-0 z-20")}>
        <div className={cn(gutterClass, "z-10 items-center rounded-tl-[0.6em]")}>
          <span className="sr-only">Row</span>
          <Minus aria-hidden className="size-[0.8em] opacity-0" />
        </div>
        {columns.map((person, index) => {
          const total = totals.get(person.id) ?? { count: 0, value: 0 };
          const own = person.id === ownerId;
          return (
            <div
              key={person.id}
              className={cn(
                "flex items-center gap-[0.3em] border-b border-r border-border px-[0.6em] py-[0.45em] transition-colors",
                own ? "bg-violet-600 text-primary-foreground" : "bg-muted"
              )}
            >
              <div className="min-w-0 flex-1">
                <h3 className={cn("truncate text-[1.05em] font-semibold leading-[1.2]", !own && "text-foreground")}>
                  {person.name}
                </h3>
                <p className={cn("text-[0.8em] leading-[1.3] tabular-nums", !own && "text-muted-foreground")}>
                  {total.count} gift{total.count === 1 ? "" : "s"}
                  {total.value > 0 && ` · ${formatCost(total.value)}`}
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`${person.name} column options`}
                    className={cn(
                      "rounded-[0.3em] p-[0.2em] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      own ? "hover:bg-background/20" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    <MoreHorizontal aria-hidden className="size-[1.1em]" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => onAddGift(person)}>
                    <Plus /> Add a gift for {person.name}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={index === 0} onSelect={() => onMovePerson(person.id, -1)}>
                    <ArrowLeft /> Move left
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={index === columns.length - 1}
                    onSelect={() => onMovePerson(person.id, 1)}
                  >
                    <ArrowRight /> Move right
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => onRemovePerson(person.id)}>
                    <UserMinus /> Take {person.name} off the board
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        })}
        <div className="flex items-center rounded-tr-[0.6em] border-b border-border bg-muted px-[0.5em]">
          {addPerson}
        </div>
      </div>
      {rows}
    </div>
  );
}
