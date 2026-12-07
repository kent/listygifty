"use client";

import { useDraggable } from "@dnd-kit/core";
import { Check, Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MatchDisplayItem } from "../match-slots";

export interface CanvasCardAction {
  label: string;
  ariaLabel: string;
  onClick: () => void;
}

interface CanvasCardProps {
  item: MatchDisplayItem;
  /** Every gift in it is bought. */
  done: boolean;
  /** Shown as a tooltip, e.g. "Purchased". */
  statusName?: string;
  picked: boolean;
  /** Something else is being placed and this card isn't part of it. */
  dimmed?: boolean;
  onPick: () => void;
  onOpen: () => void;
  /** A one-word button on the card while another gift is picked up: Combine, Swap or Insert. */
  action?: CanvasCardAction;
}

export function formatCost(cost: number): string {
  return `$${Math.round(cost).toLocaleString("en-US")}`;
}

/**
 * A gift or bundle, in the tray or on the board. Sized in em so it scales with
 * the board's zoom. Drag it with a mouse or a long press; click to pick it up
 * and place it with clicks instead; double-click for its details.
 */
export function CanvasCard({ item, done, statusName, picked, dimmed, onPick, onOpen, action }: CanvasCardProps) {
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: item.id });
  const isGroup = item.kind === "group";

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-no-pan
      title={statusName}
      className={cn(
        "group/card flex w-full cursor-grab items-center gap-[0.4em] rounded-[0.5em] border px-[0.5em] py-[0.3em] text-left transition-colors select-none touch-manipulation active:cursor-grabbing [-webkit-touch-callout:none]",
        done
          ? "border-emerald-600/40 bg-emerald-500/15 hover:border-emerald-600/70"
          : "border-border bg-card hover:border-violet-500/60",
        picked && "border-violet-600 ring-2 ring-violet-600 dark:border-violet-400 dark:ring-violet-400",
        isDragging && "opacity-40",
        dimmed && "opacity-50"
      )}
    >
      <button
        type="button"
        onClick={onPick}
        onDoubleClick={onOpen}
        aria-pressed={picked}
        aria-label={`Pick up ${item.name}`}
        className="flex min-w-0 flex-1 cursor-[inherit] items-center gap-[0.4em] rounded-[0.3em] text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {done ? (
          <Check aria-hidden className="size-[1em] shrink-0 text-emerald-700 dark:text-emerald-300" />
        ) : (
          isGroup && <Layers aria-hidden className="size-[1em] shrink-0 text-fuchsia-700 dark:text-fuchsia-400" />
        )}
        <span className="line-clamp-2 min-w-0 flex-1 break-words text-[1em] font-medium leading-[1.25] text-foreground">
          {item.name}
        </span>
      </button>
      {isGroup && (
        <span
          aria-label={`${item.giftIds.length} gifts`}
          className="shrink-0 rounded-full bg-fuchsia-500/20 px-[0.5em] text-[0.75em] leading-[1.6] text-fuchsia-800 dark:text-fuchsia-300"
        >
          {item.giftIds.length}
        </span>
      )}
      {item.cost > 0 && (
        <span className="shrink-0 text-[0.85em] tabular-nums text-muted-foreground">{formatCost(item.cost)}</span>
      )}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          aria-label={action.ariaLabel}
          className="shrink-0 cursor-pointer rounded-[0.4em] border border-violet-600/50 bg-background px-[0.5em] py-[0.1em] text-[0.8em] font-medium text-violet-800 hover:bg-violet-500/10 dark:text-violet-300"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
