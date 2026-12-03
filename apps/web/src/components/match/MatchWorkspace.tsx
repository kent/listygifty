"use client";

import { useState, useCallback, useEffect, useMemo, useRef, type CSSProperties } from "react";
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  rectIntersection,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
  type CollisionDetection,
} from "@dnd-kit/core";
import { matchArrangementsService } from "@/services";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2, Save, Users, Gift as GiftIcon, GripVertical } from "lucide-react";
import { toast } from "sonner";
import type { Gift, Person, MatchArrangement, MatchSlot, MatchGrouping, GiftStatus } from "@niftygifty/types";
import { DraggableGift } from "./DraggableGift";
import { DroppableSlot } from "./DroppableSlot";
import { GroupManageModal } from "./GroupManageModal";
import { SharedGiftEditDialog } from "./SharedGiftEditDialog";
import { AddGiftForPersonDialog } from "./AddGiftForPersonDialog";
import { combineItems, placeItem, toSlotPayload, type MatchDisplayItem } from "./match-slots";

export type { MatchDisplayItem } from "./match-slots";

const MAX_PEOPLE = 4;
const MAX_ROWS = 10;
const UNDO_MS = 10_000;

// Drop where the finger or cursor is. Keyboard drags have no pointer, so they use the dragged card.
const collisionDetection: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);

function giftCost(gift: Gift | undefined) {
  return gift?.cost ? parseFloat(gift.cost) : 0;
}

function giftItem(gift: Gift, personId: number): MatchDisplayItem {
  return { id: `gift-${gift.id}`, kind: "gift", personId, name: gift.name, cost: giftCost(gift), giftIds: [gift.id] };
}

function groupItem(group: MatchGrouping, personId: number, giftsById: Map<number, Gift>): MatchDisplayItem {
  const members = group.gift_ids.map((id) => giftsById.get(id)).filter((g): g is Gift => !!g);
  return {
    id: `group-${group.id}`,
    groupId: group.id,
    kind: "group",
    personId,
    name: group.label || members.map((g) => g.name).join(" + "),
    cost: members.reduce((sum, g) => sum + giftCost(g), 0),
    giftIds: group.gift_ids,
  };
}

interface MatchWorkspaceProps {
  holidayId: number;
  gifts: Gift[];
  people: Person[];
  statuses: GiftStatus[];
  arrangement: MatchArrangement | null;
  onArrangementChange: (arrangement: MatchArrangement) => void;
  onGiftsChange?: (gifts: Gift[]) => void;
  onPeopleChange?: (people: Person[]) => void;
}

export function MatchWorkspace({
  holidayId,
  gifts,
  people,
  statuses,
  arrangement,
  onArrangementChange,
  onGiftsChange,
  onPeopleChange,
}: MatchWorkspaceProps) {
  const [selectedPersonIds, setSelectedPersonIds] = useState<number[]>(
    arrangement?.person_ids || []
  );
  const [slots, setSlots] = useState<MatchSlot[]>(arrangement?.slots || []);
  const [groupings, setGroupings] = useState<MatchGrouping[]>(arrangement?.groupings || []);
  const [activeItem, setActiveItem] = useState<MatchDisplayItem | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rowCount, setRowCount] = useState(() => {
    if (!arrangement?.slots?.length) return 3;
    const maxRow = Math.max(...arrangement.slots.map(s => s.row_index));
    return Math.max(3, maxRow + 2);
  });
  const [manageGroupItem, setManageGroupItem] = useState<MatchDisplayItem | null>(null);
  const [editingSharedGift, setEditingSharedGift] = useState<Gift | null>(null);
  const [addGiftForPerson, setAddGiftForPerson] = useState<Person | null>(null);

  const arrangementId = useRef<number | null>(arrangement?.id ?? null);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const saveSeq = useRef(0);
  const undoToast = useRef<string | number | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    // Press and hold to drag on touch screens, so a swipe across a gift still scrolls the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor)
  );

  const giftsById = useMemo(() => new Map(gifts.map(g => [g.id, g])), [gifts]);
  const peopleById = useMemo(() => new Map(people.map(p => [p.id, p])), [people]);

  const selectedPeople = useMemo(
    () => people.filter(p => selectedPersonIds.includes(p.id)),
    [people, selectedPersonIds]
  );

  // Identify gifts shared between multiple selected people
  const { sharedGifts, giftsByPerson } = useMemo(() => {
    const selectedSet = new Set(selectedPersonIds);
    const shared: Gift[] = [];
    const map = new Map<number, Gift[]>();
    selectedPersonIds.forEach(pid => map.set(pid, []));

    gifts.forEach(g => {
      const selectedRecipients = g.recipients.map(r => r.id).filter(id => selectedSet.has(id));
      if (selectedRecipients.length >= 2) {
        shared.push(g);
      } else if (selectedRecipients.length === 1) {
        map.get(selectedRecipients[0])?.push(g);
      }
    });

    return { sharedGifts: shared, giftsByPerson: map };
  }, [gifts, selectedPersonIds]);

  const groupingsById = useMemo(() => new Map(groupings.map(g => [g.id, g])), [groupings]);

  const displayItemsByPerson = useMemo(() => {
    const map = new Map<number, MatchDisplayItem[]>();

    selectedPersonIds.forEach(pid => {
      const personGroups = groupings.filter(g => g.person_id === pid);
      const groupedGiftIds = new Set(personGroups.flatMap(g => g.gift_ids));
      map.set(pid, [
        ...personGroups.map(g => groupItem(g, pid, giftsById)),
        ...(giftsByPerson.get(pid) || []).filter(g => !groupedGiftIds.has(g.id)).map(g => giftItem(g, pid)),
      ]);
    });

    return map;
  }, [groupings, giftsById, giftsByPerson, selectedPersonIds]);

  const sharedGiftsWithRecipients = useMemo(() => {
    return sharedGifts.map(gift => ({
      gift,
      recipients: gift.recipients
        .filter(r => selectedPersonIds.includes(r.id))
        .map(r => r.name),
    }));
  }, [sharedGifts, selectedPersonIds]);

  const displayItemMap = useMemo(() => {
    const map = new Map<string, MatchDisplayItem>();
    displayItemsByPerson.forEach(items => {
      items.forEach(item => map.set(item.id, item));
    });
    return map;
  }, [displayItemsByPerson]);

  const placedItemIds = useMemo(() => {
    const set = new Set<string>();
    slots
      .filter(s => selectedPersonIds.includes(s.person_id))
      .forEach(s => {
        if (s.gift_id) set.add(`gift-${s.gift_id}`);
        if (s.group_key) set.add(`group-${s.group_key}`);
      });
    return set;
  }, [slots, selectedPersonIds]);

  const unplacedItemsByPerson = useMemo(() => {
    const map = new Map<number, MatchDisplayItem[]>();
    selectedPersonIds.forEach(pid => {
      const items = displayItemsByPerson.get(pid) || [];
      map.set(pid, items.filter(item => !placedItemIds.has(item.id)));
    });
    return map;
  }, [displayItemsByPerson, placedItemIds, selectedPersonIds]);

  // Only a gift still in the pool can be picked up; placing or combining it ends the pick.
  const pickedItem = useMemo(() => {
    const item = pickedId ? displayItemMap.get(pickedId) : undefined;
    return item && !placedItemIds.has(item.id) ? item : null;
  }, [pickedId, displayItemMap, placedItemIds]);
  const pickedOwner = pickedItem ? peopleById.get(pickedItem.personId)?.name : undefined;

  useEffect(() => {
    if (!pickedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickedId(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [pickedItem]);

  // Every change goes through here. Saves run one at a time so the server sees them in
  // order, and only the newest response is applied so an older one can't undo a newer edit.
  const commit = useCallback(
    (nextSlots: MatchSlot[], nextGroupings: MatchGrouping[], failure = "Failed to save"): Promise<boolean> => {
      if (undoToast.current !== null) {
        toast.dismiss(undoToast.current);
        undoToast.current = null;
      }
      setSlots(nextSlots);
      setGroupings(nextGroupings);
      if (selectedPersonIds.length < 2) return Promise.resolve(true);

      const seq = ++saveSeq.current;
      const personIds = selectedPersonIds;
      const save = async () => {
        try {
          arrangementId.current ??= (
            await matchArrangementsService.create({ holiday_id: holidayId, person_ids: personIds })
          ).id;
          const result = await matchArrangementsService.update(arrangementId.current, {
            person_ids: personIds,
            slots: toSlotPayload(nextSlots),
            groupings: nextGroupings,
          });
          onArrangementChange(result);
          if (seq === saveSeq.current) {
            setSlots(result.slots);
            setGroupings(result.groupings || []);
          }
          return true;
        } catch {
          toast.error(failure);
          return false;
        }
      };
      const run = saveQueue.current.then(save);
      saveQueue.current = run;
      return run;
    },
    [holidayId, onArrangementChange, selectedPersonIds]
  );

  const handleAddPerson = useCallback((personId: string) => {
    const id = Number(personId);
    if (selectedPersonIds.length >= MAX_PEOPLE) {
      toast.error(`Maximum ${MAX_PEOPLE} people allowed`);
      return;
    }
    if (!selectedPersonIds.includes(id)) {
      setSelectedPersonIds(prev => [...prev, id]);
    }
  }, [selectedPersonIds]);

  const handleRemovePerson = useCallback((personId: number) => {
    setSelectedPersonIds(prev => prev.filter(id => id !== personId));
    setSlots(prev => prev.filter(s => s.person_id !== personId));
    setGroupings(prev => prev.filter(g => g.person_id !== personId));
  }, []);

  const placeAt = useCallback(
    (item: MatchDisplayItem, personId: number, rowIndex: number) => {
      if (personId !== item.personId) {
        const owner = peopleById.get(item.personId)?.name ?? "its person";
        toast.error(`${item.name} is for ${owner}. Put it in ${owner}'s column.`);
        return;
      }
      setPickedId(null);
      const next = placeItem(slots, item, rowIndex);
      if (next !== slots) void commit(next, groupings);
    },
    [commit, groupings, peopleById, slots]
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setPickedId(null);
    setActiveItem(displayItemMap.get(String(event.active.id)) || null);
  }, [displayItemMap]);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    setActiveItem(null);
    const item = displayItemMap.get(String(event.active.id));
    if (!item || !event.over) return;
    const [personId, rowIndex] = String(event.over.id).split("-").map(Number);
    placeAt(item, personId, rowIndex);
  }, [displayItemMap, placeAt]);

  const handleCombine = useCallback(
    (target: MatchDisplayItem) => {
      if (!pickedItem) return;
      const before = { slots, groupings };
      const next = combineItems(slots, groupings, pickedItem, target, crypto.randomUUID?.() ?? `grp-${Date.now()}`);
      setPickedId(null);
      void commit(next.slots, next.groupings, "Failed to combine gifts");
      undoToast.current = toast.success(`Combined ${target.name} and ${pickedItem.name}`, {
        duration: UNDO_MS,
        action: {
          label: "Undo",
          onClick: () => void commit(before.slots, before.groupings, "Failed to undo"),
        },
      });
    },
    [commit, groupings, pickedItem, slots]
  );

  const handleRemoveFromSlot = useCallback(
    (personId: number, rowIndex: number) =>
      void commit(slots.filter(s => !(s.person_id === personId && s.row_index === rowIndex)), groupings),
    [commit, groupings, slots]
  );

  const handleAddRow = useCallback(() => {
    if (rowCount < MAX_ROWS) {
      setRowCount(prev => prev + 1);
    }
  }, [rowCount]);

  const handleRenameGroup = useCallback(
    (groupId: string) => {
      const group = groupings.find(g => g.id === groupId);
      if (!group) return;
      const nextLabel = window.prompt("Group label", group.label)?.trim();
      if (!nextLabel || nextLabel === group.label) return;
      void commit(slots, groupings.map(g => (g.id === groupId ? { ...g, label: nextLabel } : g)), "Failed to rename group");
    },
    [commit, groupings, slots]
  );

  const handleRemoveGroup = useCallback(
    (groupId: string) =>
      void commit(
        slots.filter(s => s.group_key !== groupId),
        groupings.filter(g => g.id !== groupId),
        "Failed to split group"
      ),
    [commit, groupings, slots]
  );

  const handleRemoveGiftFromGroup = useCallback(
    (groupId: string, giftId: number) => {
      const group = groupings.find(g => g.id === groupId);
      if (!group) return;

      // A group of two dissolves; its other gift goes back to the pool.
      const dissolves = group.gift_ids.length <= 2;
      const updatedGroupings = dissolves
        ? groupings.filter(g => g.id !== groupId)
        : groupings.map(g => (g.id === groupId ? { ...g, gift_ids: g.gift_ids.filter(id => id !== giftId) } : g));
      const updatedSlots = dissolves ? slots.filter(s => s.group_key !== groupId) : slots;

      if (manageGroupItem?.groupId === groupId) {
        const updatedGroup = updatedGroupings.find(g => g.id === groupId);
        setManageGroupItem(updatedGroup ? groupItem(updatedGroup, manageGroupItem.personId, giftsById) : null);
      }

      void commit(updatedSlots, updatedGroupings, "Failed to update group");
    },
    [commit, giftsById, groupings, manageGroupItem, slots]
  );

  const handleSave = useCallback(async () => {
    if (selectedPersonIds.length < 2) {
      toast.error("Select at least 2 people to compare");
      return;
    }
    setSaving(true);
    if (await commit(slots, groupings, "Failed to save arrangement")) toast.success("Arrangement saved!");
    setSaving(false);
  }, [commit, groupings, selectedPersonIds.length, slots]);

  const availablePeopleToAdd = people.filter(p => !selectedPersonIds.includes(p.id));

  const handleSharedGiftUpdated = useCallback((updatedGift: Gift) => {
    onGiftsChange?.(gifts.map(g => g.id === updatedGift.id ? updatedGift : g));
  }, [gifts, onGiftsChange]);

  const handleGiftCreated = useCallback((newGift: Gift) => {
    // New gifts should appear at the top.
    onGiftsChange?.([newGift, ...gifts.filter((g) => g.id !== newGift.id)]);
  }, [gifts, onGiftsChange]);

  const handlePersonCreated = useCallback((newPerson: Person) => {
    onPeopleChange?.([...people, newPerson]);
  }, [people, onPeopleChange]);

  const slotItem = useCallback(
    (slot: MatchSlot | undefined, personId: number): MatchDisplayItem | null => {
      if (slot?.group_key) {
        const grouping = groupingsById.get(slot.group_key);
        return displayItemMap.get(`group-${slot.group_key}`) ?? (grouping ? groupItem(grouping, personId, giftsById) : null);
      }
      if (slot?.gift_id) {
        const gift = giftsById.get(slot.gift_id);
        return displayItemMap.get(`gift-${slot.gift_id}`) ?? (gift ? giftItem(gift, personId) : null);
      }
      return null;
    },
    [displayItemMap, giftsById, groupingsById]
  );

  const totals = useMemo(() => {
    const map = new Map<number, { count: number; value: number }>();
    selectedPersonIds.forEach(pid => {
      const personSlots = slots.filter(s => s.person_id === pid && (s.gift_id || s.group_key));
      const value = personSlots.reduce((sum, s) => {
        const giftIds = s.gift_id ? [s.gift_id] : groupingsById.get(s.group_key!)?.gift_ids ?? [];
        return sum + giftIds.reduce((acc, id) => acc + giftCost(giftsById.get(id)), 0);
      }, 0);
      map.set(pid, { count: personSlots.length, value });
    });
    return map;
  }, [slots, selectedPersonIds, giftsById, groupingsById]);

  const columns = { "--match-cols": selectedPersonIds.length } as CSSProperties;

  return (
    <DndContext
      id="match-workspace"
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveItem(null)}
    >
      <div className={`space-y-6 ${pickedItem ? "pb-24" : ""}`}>
        {/* People Selector */}
        <Card className="border-border">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-violet-700 dark:text-violet-400" />
              Select People to Compare
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-3 items-center">
              {selectedPeople.map(person => (
                <div
                  key={person.id}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-500/20 border border-violet-500/30"
                >
                  <span className="text-foreground font-medium">{person.name}</span>
                  <button
                    onClick={() => handleRemovePerson(person.id)}
                    aria-label={`Remove ${person.name} from comparison`}
                    className="text-muted-foreground hover:text-red-700 dark:hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              {selectedPersonIds.length < MAX_PEOPLE && availablePeopleToAdd.length > 0 && (
                <Select onValueChange={handleAddPerson}>
                  <SelectTrigger aria-label="Add person" className="w-[180px] border-dashed border-input">
                    <SelectValue placeholder="Add person..." />
                  </SelectTrigger>
                  <SelectContent>
                    {availablePeopleToAdd.map(p => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-2">
              {selectedPersonIds.length}/{MAX_PEOPLE} people selected
            </p>

            {/* Quick Stats */}
            {selectedPersonIds.length >= 2 && (
              <div className="mt-4 pt-4 border-t border-border flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {selectedPeople.map(person => {
                  const count = (giftsByPerson.get(person.id) || []).length;
                  return (
                    <span key={person.id} className="text-muted-foreground">
                      <span className="text-foreground font-medium">{person.name}:</span>{" "}
                      {count} gift{count !== 1 ? "s" : ""}
                    </span>
                  );
                })}
                {sharedGifts.length > 0 && (
                  <a
                    href="#shared-gifts"
                    className="text-amber-800 hover:text-amber-900 dark:text-amber-400 dark:hover:text-amber-300 transition-colors"
                  >
                    {sharedGifts.length} shared gift{sharedGifts.length !== 1 ? "s" : ""} ↓
                  </a>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {selectedPersonIds.length >= 2 && (
          <>
            <section
              aria-labelledby="match-how-to"
              className="rounded-lg border border-violet-500/30 bg-violet-500/5 px-4 py-3 text-sm text-muted-foreground"
            >
              <p id="match-how-to" className="font-medium text-foreground">How matching works</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                <li>Each column is one person. Put similar gifts in the same row to keep things even.</li>
                <li>Tap a gift under Available Gifts, then tap a row in that person&apos;s column. On a computer you can drag it there instead.</li>
                <li>To bundle small gifts into one, tap a gift, then tap Combine on another. You can undo it, or split it later.</li>
              </ol>
            </section>

            {/* Matching Grid */}
            <div className="-m-1 overflow-x-auto p-1">
              <div
                className="grid gap-3 sm:gap-4 [grid-template-columns:repeat(var(--match-cols),minmax(140px,1fr))]"
                style={columns}
              >
                {selectedPeople.map(person => {
                  const personTotal = totals.get(person.id);
                  const canPlace = pickedItem?.personId === person.id;
                  return (
                    <Card key={person.id} className="border-border">
                      <CardHeader className="pb-2 px-3 sm:px-6">
                        <CardTitle className="text-lg text-foreground flex flex-wrap items-baseline justify-between gap-x-2">
                          <span className="truncate">{person.name}</span>
                          {personTotal && (
                            <span className="text-sm font-normal text-muted-foreground flex-shrink-0">
                              {personTotal.count} gift{personTotal.count !== 1 ? "s" : ""} • ${personTotal.value.toFixed(0)}
                            </span>
                          )}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2 px-3 sm:px-6">
                        {Array.from({ length: rowCount }).map((_, rowIndex) => {
                          const slot = slots.find(s => s.person_id === person.id && s.row_index === rowIndex);
                          return (
                            <DroppableSlot
                              key={`${person.id}-${rowIndex}`}
                              id={`${person.id}-${rowIndex}`}
                              item={slotItem(slot, person.id)}
                              rowIndex={rowIndex}
                              onRemove={() => handleRemoveFromSlot(person.id, rowIndex)}
                              onManageGroup={setManageGroupItem}
                              onPlace={canPlace ? () => placeAt(pickedItem, person.id, rowIndex) : undefined}
                              placingName={pickedItem?.name}
                              dimmed={!!pickedItem && !canPlace}
                            />
                          );
                        })}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="w-full border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-input"
                          onClick={handleAddRow}
                          disabled={rowCount >= MAX_ROWS}
                        >
                          <Plus className="h-4 w-4 mr-1" />
                          Add Row
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>

            {/* Unplaced Gifts Pool */}
            <Card className="border-border">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <GiftIcon className="h-5 w-5 text-fuchsia-700 dark:text-fuchsia-400" />
                  Available Gifts
                </CardTitle>
              </CardHeader>
              <CardContent className="px-3 sm:px-6">
                {/* Stacked on phones, since only the rows above need to sit side by side. */}
                <div className="-m-1 overflow-x-auto p-1">
                  <div
                    className="grid gap-4 sm:[grid-template-columns:repeat(var(--match-cols),minmax(160px,1fr))]"
                    style={columns}
                  >
                    {selectedPeople.map(person => {
                      const unplaced = unplacedItemsByPerson.get(person.id) || [];
                      return (
                        <div key={person.id} className="space-y-2">
                          <h3 className="text-sm font-medium text-muted-foreground mb-2">{person.name}&apos;s Gifts</h3>
                          {unplaced.length === 0 ? (
                            <p className="text-sm text-muted-foreground italic">All gifts placed</p>
                          ) : (
                            <div className="space-y-2">
                              {unplaced.map(item => {
                                const gift = item.kind === "gift" ? giftsById.get(item.giftIds[0]) : undefined;
                                const picked = pickedItem?.id === item.id;
                                const canCombine = !!pickedItem && !picked && pickedItem.personId === item.personId;
                                return (
                                  <DraggableGift
                                    key={item.id}
                                    item={item}
                                    selected={picked}
                                    onSelect={() => setPickedId(picked ? null : item.id)}
                                    onCombine={canCombine ? () => handleCombine(item) : undefined}
                                    combineWithName={pickedItem?.name}
                                    onRenameGroup={handleRenameGroup}
                                    onRemoveGroup={handleRemoveGroup}
                                    onEdit={gift ? () => setEditingSharedGift(gift) : undefined}
                                  />
                                );
                              })}
                            </div>
                          )}
                          <button
                            onClick={() => setAddGiftForPerson(person)}
                            className="w-full text-left px-3 py-2 text-sm text-muted-foreground hover:text-violet-700 dark:hover:text-violet-400 hover:bg-muted/50 rounded-lg transition-colors"
                          >
                            + Add Gift for {person.name}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Shared Gifts Section */}
            {sharedGiftsWithRecipients.length > 0 && (
              <Card id="shared-gifts" className="border-dashed border-amber-500/30 scroll-mt-4">
                <CardHeader className="pb-4">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Users className="h-5 w-5 text-amber-800 dark:text-amber-400" />
                    Shared Gifts
                    <span className="text-sm font-normal text-muted-foreground">
                      (for multiple people)
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {sharedGiftsWithRecipients.map(({ gift, recipients }) => (
                      <button
                        key={gift.id}
                        onClick={() => setEditingSharedGift(gift)}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/20 hover:border-amber-500/40 transition-colors text-left"
                      >
                        <div className="flex items-center gap-2">
                          <GiftIcon className="h-4 w-4 text-amber-800 dark:text-amber-400" />
                          <span className="font-medium text-foreground">{gift.name}</span>
                          <span className="text-sm text-muted-foreground">
                            → {recipients.join(" & ")}
                          </span>
                        </div>
                        <span className="text-amber-800 dark:text-amber-300">
                          ${gift.cost ? parseFloat(gift.cost).toFixed(0) : 0}
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground mt-3">
                    Click a gift to edit recipients or givers.
                  </p>
                </CardContent>
              </Card>
            )}

            {/* Save Button - for saving person selection changes */}
            {!arrangement?.id && (
              <div className="flex justify-end">
                <Button
                  onClick={handleSave}
                  disabled={saving}
                  className="bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {saving ? "Saving..." : "Create Arrangement"}
                </Button>
              </div>
            )}
          </>
        )}

        {selectedPersonIds.length < 2 && (
          <div className="text-center py-12 text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>Select at least 2 people to start matching gifts</p>
          </div>
        )}
      </div>

      {pickedItem && (
        <div
          role="status"
          aria-label="Picked-up gift"
          className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-xl items-center gap-3 rounded-xl border border-violet-500/40 bg-card px-4 py-3 shadow-lg"
        >
          <p className="flex-1 text-sm text-foreground">
            <span className="font-medium">{pickedItem.name}</span> is picked up. Tap a row in {pickedOwner}&apos;s
            column, or tap Combine on another of {pickedOwner}&apos;s gifts.
          </p>
          <Button variant="outline" size="sm" onClick={() => setPickedId(null)}>
            Cancel
          </Button>
        </div>
      )}

      <DragOverlay>
        {activeItem && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-600 border border-violet-400 shadow-lg text-primary-foreground">
            <GripVertical className="h-4 w-4 opacity-50" />
            <span className="font-medium">{activeItem.name}</span>
            {typeof activeItem.cost === "number" && (
              <span className="text-primary-foreground">${activeItem.cost.toFixed(0)}</span>
            )}
          </div>
        )}
      </DragOverlay>

      <GroupManageModal
        open={!!manageGroupItem}
        onOpenChange={(open) => !open && setManageGroupItem(null)}
        item={manageGroupItem}
        gifts={gifts}
        onRemoveGiftFromGroup={handleRemoveGiftFromGroup}
      />

      <SharedGiftEditDialog
        gift={editingSharedGift}
        people={people}
        open={!!editingSharedGift}
        onOpenChange={(open) => !open && setEditingSharedGift(null)}
        onGiftUpdated={handleSharedGiftUpdated}
        onPersonCreated={handlePersonCreated}
      />

      <AddGiftForPersonDialog
        person={addGiftForPerson}
        people={people}
        onPersonCreated={handlePersonCreated}
        holidayId={holidayId}
        statuses={statuses}
        open={!!addGiftForPerson}
        onOpenChange={(open) => !open && setAddGiftForPerson(null)}
        onGiftCreated={handleGiftCreated}
      />
    </DndContext>
  );
}
