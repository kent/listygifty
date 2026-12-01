"use client";

import {
  formatGiftPersonSummary,
  type GiftPersonChip,
  type GiftPersonFilter,
} from "@niftygifty/types";
import { cn } from "@/lib/utils";

interface GiftPersonChipsProps {
  chips: GiftPersonChip[];
  totalCount: number;
  selected: GiftPersonFilter;
  onSelect: (filter: GiftPersonFilter) => void;
  className?: string;
}

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const formatMoney = (value: number) => money.format(value);

const CHIP_CLASS =
  "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors";
const IDLE_CLASS = "border-border bg-card text-foreground hover:bg-muted";
const ACTIVE_CLASS = "border-primary bg-primary text-primary-foreground";

export function GiftPersonChips({ chips, totalCount, selected, onSelect, className }: GiftPersonChipsProps) {
  const selectedChip = chips.find((chip) => chip.key === selected);

  return (
    <div
      className={cn("sticky top-0 z-20 -mx-4 bg-background/95 px-4 py-2 backdrop-blur", className)}
      data-testid="gift-person-chips"
    >
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter gifts by person">
        <button
          type="button"
          aria-pressed={selected === null}
          onClick={() => onSelect(null)}
          className={cn(CHIP_CLASS, selected === null ? ACTIVE_CLASS : IDLE_CLASS)}
        >
          All
          <span className="text-xs opacity-80">{totalCount}</span>
        </button>
        {chips.map((chip) => {
          const isSelected = chip.key === selected;
          return (
            <button
              key={chip.key}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(isSelected ? null : chip.key)}
              className={cn(CHIP_CLASS, isSelected ? ACTIVE_CLASS : IDLE_CLASS)}
            >
              <span
                aria-hidden="true"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-violet-500/20 text-[10px] font-semibold"
              >
                {chip.initials}
              </span>
              <span className="max-w-[10rem] truncate">{chip.name}</span>
              <span className="text-xs opacity-80">{chip.count}</span>
            </button>
          );
        })}
      </div>
      {selectedChip && (
        <p role="status" className="px-1 pt-1 text-sm text-muted-foreground">
          {selectedChip.name}: {formatGiftPersonSummary(selectedChip, formatMoney)}
        </p>
      )}
    </div>
  );
}
