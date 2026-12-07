"use client";

import { useState } from "react";
import { UserPlus, Users } from "lucide-react";
import type { Person } from "@niftygifty/types";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface AddPersonPopoverProps {
  /** People who aren't a column yet. */
  people: Person[];
  /** How many gifts on this list each of them has. */
  giftCounts: Map<number, number>;
  /** Columns left before the board is full. */
  room: number;
  onAdd: (personIds: number[]) => void;
  /** Rendered in the board's header row, so it scales with zoom. */
  className?: string;
}

export function AddPersonPopover({ people, giftCounts, room, onAdd, className }: AddPersonPopoverProps) {
  const [open, setOpen] = useState(false);
  const count = (person: Person) => giftCounts.get(person.id) ?? 0;
  const sorted = [...people].sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name));
  const withGifts = sorted.filter((person) => count(person) > 0);
  const others = sorted.filter((person) => count(person) === 0);
  const full = room <= 0;

  const add = (ids: number[]) => {
    onAdd(ids);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={full || people.length === 0}
          title={full ? "The board is full" : undefined}
          className={
            className ??
            "flex items-center gap-[0.4em] rounded-[0.5em] border border-dashed border-input px-[0.6em] py-[0.4em] text-[0.9em] font-medium text-muted-foreground outline-none hover:border-violet-500/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          }
        >
          <UserPlus aria-hidden className="size-[1.1em]" />
          Add person
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandInput placeholder="Find a person..." />
          <CommandList>
            <CommandEmpty>No one by that name.</CommandEmpty>
            {withGifts.length > 1 && (
              <CommandGroup>
                <CommandItem
                  value="everyone with gifts on this list"
                  onSelect={() => add(withGifts.map((person) => person.id))}
                >
                  <Users className="mr-2 h-4 w-4" />
                  Everyone with gifts ({Math.min(withGifts.length, room)})
                </CommandItem>
              </CommandGroup>
            )}
            {withGifts.length > 0 && (
              <CommandGroup heading="Has gifts on this list">
                {withGifts.map((person) => (
                  <CommandItem key={person.id} value={`${person.name} ${person.id}`} onSelect={() => add([person.id])}>
                    <span className="flex-1 truncate">{person.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {count(person)} gift{count(person) === 1 ? "" : "s"}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {others.length > 0 && (
              <CommandGroup heading={withGifts.length > 0 ? "Everyone else" : undefined}>
                {others.map((person) => (
                  <CommandItem key={person.id} value={`${person.name} ${person.id}`} onSelect={() => add([person.id])}>
                    <span className="truncate">{person.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
