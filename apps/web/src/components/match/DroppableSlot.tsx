"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import { X, GripVertical, Layers } from "lucide-react";
import type { MatchDisplayItem } from "./match-slots";

interface DroppableSlotProps {
  id: string;
  item: MatchDisplayItem | null | undefined;
  rowIndex: number;
  onRemove: () => void;
  onManageGroup?: (item: MatchDisplayItem) => void;
  /** Set while a gift for this column's person is picked up. */
  onPlace?: () => void;
  placingName?: string;
  /** A gift for someone else is picked up, so this row can't take it. */
  dimmed?: boolean;
}

function DraggableSlotItem({
  item,
  onManageGroup,
  onRemove,
  onPlace,
  placingName,
}: {
  item: MatchDisplayItem;
  onManageGroup?: (item: MatchDisplayItem) => void;
  onRemove: () => void;
  onPlace?: () => void;
  placingName?: string;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: item.id,
  });

  const isGroup = item.kind === "group";
  const giftCount = item.giftIds.length;

  const handleClick = () => {
    if (!onPlace && isGroup) onManageGroup?.(item);
  };

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      onClick={handleClick}
      className={`flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-2 rounded transition-all cursor-grab active:cursor-grabbing select-none touch-manipulation [-webkit-touch-callout:none] ${
        isDragging ? "opacity-50" : ""
      } ${isGroup ? "hover:bg-accent" : ""}`}
    >
      {/* The whole row drags by pointer. Only the handle takes keyboard focus, so the
          remove button isn't nested in another control and keeps its keys. Phones hide
          the handle to leave room for the name; they move gifts by tapping or holding. */}
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        type="button"
        aria-label={`Move ${item.name}`}
        className="hidden sm:block flex-shrink-0 rounded-sm text-muted-foreground cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      {isGroup && <Layers className="h-4 w-4 text-fuchsia-700 dark:text-fuchsia-400 flex-shrink-0" />}
      <span className="text-foreground font-medium line-clamp-2 break-words flex-1 min-w-0">{item.name}</span>
      {isGroup && (
        <span className="text-xs bg-fuchsia-500/20 text-fuchsia-800 dark:text-fuchsia-300 px-2 py-0.5 rounded-full flex-shrink-0">
          {giftCount}
        </span>
      )}
      {Number.isFinite(item.cost) && (
        <span className="text-muted-foreground text-sm flex-shrink-0">
          ${Number(item.cost).toFixed(0)}
        </span>
      )}
      {onPlace ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlace();
          }}
          aria-label={`Put ${placingName} here instead of ${item.name}`}
          className="flex-shrink-0 rounded-md border border-violet-600/40 px-2 py-1 text-xs font-medium text-violet-800 hover:bg-violet-500/10 dark:text-violet-300"
        >
          Swap
        </button>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${item.name} from slot`}
          className="text-muted-foreground hover:text-red-700 dark:hover:text-red-400 transition-colors flex-shrink-0 ml-1"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function DroppableSlot({ id, item, rowIndex, onRemove, onManageGroup, onPlace, placingName, dimmed }: DroppableSlotProps) {
  const { isOver, setNodeRef } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className={`min-h-[44px] rounded-lg border-2 border-dashed transition-all ${
        isOver
          ? "border-violet-500 bg-violet-50 dark:bg-violet-500/20"
          : onPlace
          ? "border-violet-500/70 bg-violet-50/60 dark:bg-violet-500/10"
          : item
          ? "border-input bg-muted/50"
          : "border-border/50 bg-muted/30"
      } ${dimmed ? "opacity-50" : ""}`}
    >
      {item ? (
        <DraggableSlotItem
          item={item}
          onManageGroup={onManageGroup}
          onRemove={onRemove}
          onPlace={onPlace}
          placingName={placingName}
        />
      ) : onPlace ? (
        <button
          type="button"
          onClick={onPlace}
          aria-label={`Put ${placingName} in row ${rowIndex + 1}`}
          className="flex w-full items-center justify-center h-[40px] text-violet-800 dark:text-violet-300 text-sm font-medium rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Tap to put it here
        </button>
      ) : (
        <div className="flex items-center justify-center h-[40px] text-muted-foreground text-sm">
          Row {rowIndex + 1}
        </div>
      )}
    </div>
  );
}
