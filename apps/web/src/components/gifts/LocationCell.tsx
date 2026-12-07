"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { cn } from "@/lib/utils";

export const GIFT_LOCATION_MAX_LENGTH = 255;

interface LocationCellProps {
  value: string | null | undefined;
  onChange: (value: string) => void;
  /** Names the gift in the accessible labels. */
  giftLabel: string;
  /** Lets the owner open the editor for a gift with no location, such as from a row menu. */
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  className?: string;
}

/**
 * Where a gift is stored or hidden. With no location it renders nothing until
 * edited, so rows stay compact; with one it is a muted line under the gift name.
 */
export function LocationCell({ value, onChange, giftLabel, editing, onEditingChange, className }: LocationCellProps) {
  const saved = value ?? "";
  const [draft, setDraft] = useState(saved);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    setDraft(saved);
  }, [saved]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (restoreFocusRef.current) {
      restoreFocusRef.current = false;
      triggerRef.current?.focus();
    }
  }, [editing]);

  function commit() {
    onEditingChange(false);
    const next = draft.trim();
    setDraft(next);
    if (next !== saved) onChange(next);
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        aria-label={`Location of ${giftLabel}`}
        maxLength={GIFT_LOCATION_MAX_LENGTH}
        value={draft}
        placeholder="e.g. basement closet, top shelf"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            restoreFocusRef.current = true;
            commit();
          } else if (event.key === "Escape") {
            restoreFocusRef.current = true;
            setDraft(saved);
            onEditingChange(false);
          }
        }}
        className={cn(
          "w-full rounded bg-transparent px-2 py-0.5 text-xs outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-1",
          className
        )}
      />
    );
  }

  if (!saved) return null;

  return (
    <button
      ref={triggerRef}
      type="button"
      aria-label={`Location of ${giftLabel}: ${saved}. Edit`}
      onClick={() => onEditingChange(true)}
      className={cn(
        "flex w-full min-w-0 items-center gap-1 rounded px-2 py-0.5 text-left text-xs text-muted-foreground",
        "outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
    >
      <MapPin className="h-3 w-3 shrink-0" aria-hidden />
      <span className="truncate">{saved}</span>
    </button>
  );
}
