"use client";

import { useDraggable } from "@dnd-kit/core";
import { Combine, GripVertical, Layers, Pencil, Ungroup } from "lucide-react";
import type { MatchDisplayItem } from "./match-slots";

interface DraggableGiftProps {
  item: MatchDisplayItem;
  selected?: boolean;
  onSelect?: () => void;
  /** Set while another gift for the same person is picked up. */
  onCombine?: () => void;
  combineWithName?: string;
  onRenameGroup?: (id: string) => void;
  onRemoveGroup?: (id: string) => void;
  onEdit?: () => void;
}

export function DraggableGift({
  item,
  selected = false,
  onSelect,
  onCombine,
  combineWithName,
  onRenameGroup,
  onRemoveGroup,
  onEdit,
}: DraggableGiftProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({
    id: item.id,
  });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined;

  const isGroup = item.kind === "group";

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      className={`group/gift flex items-center gap-2 px-3 py-2 rounded-lg border cursor-grab active:cursor-grabbing transition-all select-none touch-manipulation [-webkit-touch-callout:none] ${
        isDragging
          ? "opacity-50 bg-violet-600/50 border-violet-400"
          : selected
            ? "bg-violet-50 border-violet-600 ring-2 ring-violet-600 dark:bg-violet-700/40 dark:border-violet-400/80 dark:ring-violet-400"
            : "bg-muted/50 border-border hover:border-violet-500/50 hover:bg-muted"
      }`}
    >
      {/* The whole row drags by pointer. Only the handle takes keyboard focus, so the
          row's own buttons aren't nested in another control and keep their keys. */}
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        type="button"
        aria-label={`Move ${item.name}`}
        className="flex-shrink-0 rounded-sm text-muted-foreground cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`Pick ${item.name} to place`}
        className="flex flex-1 min-w-0 items-center gap-2 text-left rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {isGroup && <Layers className="h-4 w-4 text-fuchsia-700 dark:text-fuchsia-400 flex-shrink-0" />}
        <span className="text-foreground font-medium line-clamp-2 break-words flex-1 min-w-0">{item.name}</span>
        {Number.isFinite(item.cost) && (
          <span className="text-muted-foreground text-sm flex-shrink-0">
            ${Number(item.cost).toFixed(0)}
          </span>
        )}
      </button>
      {onCombine ? (
        <button
          type="button"
          onClick={onCombine}
          aria-label={`Combine ${combineWithName} with ${item.name}`}
          className="flex flex-shrink-0 items-center gap-1 rounded-md border border-fuchsia-600/40 px-2 py-1 text-xs font-medium text-fuchsia-800 hover:bg-fuchsia-500/10 dark:text-fuchsia-300"
        >
          <Combine className="h-3.5 w-3.5" />
          Combine
        </button>
      ) : isGroup ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onRenameGroup?.(item.groupId!)}
            aria-label={`Rename group ${item.name}`}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onRemoveGroup?.(item.groupId!)}
            aria-label={`Split ${item.name} into separate gifts`}
            title="Split into separate gifts"
            className="text-muted-foreground hover:text-red-700 dark:hover:text-red-400 transition-colors"
          >
            <Ungroup className="h-4 w-4" />
          </button>
        </div>
      ) : onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${item.name}`}
          className="opacity-0 group-hover/gift:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 text-muted-foreground hover:text-violet-700 dark:hover:text-violet-400 transition-all"
        >
          <Pencil className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
