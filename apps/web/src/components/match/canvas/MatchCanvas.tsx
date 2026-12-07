"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { Layers, Users } from "lucide-react";
import { toast } from "sonner";
import {
  MATCH_MAX_PEOPLE,
  isGiftComplete,
  type Gift,
  type GiftStatus,
  type Holiday,
  type MatchArrangement,
  type Person,
} from "@niftygifty/types";
import { Button } from "@/components/ui/button";
import { AddGiftForPersonDialog } from "../AddGiftForPersonDialog";
import { GroupManageModal } from "../GroupManageModal";
import { SharedGiftEditDialog } from "../SharedGiftEditDialog";
import {
  addPeople,
  addSection,
  appendItem,
  boardRowCount,
  buildBoardItems,
  canAddSection,
  insertItem,
  insertRowAbove,
  insertRowBelow,
  moveItem,
  movePerson,
  nextSectionRow,
  placeAll,
  pruneBoard,
  removePerson,
  removeRow,
  removeSection,
  renameSection,
  slotItem,
  unplaceItem,
  type BoardState,
} from "../match-board";
import { combineItems, giftItem, groupItem, type MatchDisplayItem } from "../match-slots";
import { AddPersonPopover } from "./AddPersonPopover";
import { CanvasBoard, type DropTarget, type Placing } from "./CanvasBoard";
import { formatCost } from "./CanvasCard";
import { CanvasToolbar } from "./CanvasToolbar";
import { CanvasTray } from "./CanvasTray";
import { useCanvasViewport } from "./use-canvas-viewport";
import { useMatchBoard } from "./use-match-board";

const UNDO_TOAST_MS = 10_000;
const NARROW_SCREEN_PX = 768;

interface MatchCanvasProps {
  holiday: Holiday;
  gifts: Gift[];
  people: Person[];
  statuses: GiftStatus[];
  arrangement: MatchArrangement | null;
  onArrangementChange?: (arrangement: MatchArrangement) => void;
  onGiftsChange: (gifts: Gift[]) => void;
  onPeopleChange: (people: Person[]) => void;
}

function parseDropId(id: string | number | undefined): DropTarget | "tray" | null {
  const [kind, row] = String(id ?? "").split(":");
  if (kind === "tray") return "tray";
  if ((kind === "row" || kind === "append") && row !== undefined) return { kind, row: Number(row) };
  return null;
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/**
 * Canvas mode for gift matching: a full-screen board with a column per person
 * and a tray of gifts down the side. Drag a gift onto a row in its person's
 * column and line similar gifts up across the row.
 */
export function MatchCanvas({
  holiday,
  gifts,
  people,
  statuses,
  arrangement,
  onArrangementChange,
  onGiftsChange,
  onPeopleChange,
}: MatchCanvasProps) {
  const { board, update, undo, redo, retry, canUndo, canRedo, saveStatus } = useMatchBoard({
    holidayId: holiday.id,
    arrangement,
    gifts,
    onArrangementChange,
  });
  const { viewportRef, boardRef, zoom, zoomIn, zoomOut, resetZoom, fit, panning, onPointerDown } = useCanvasViewport();
  const headerRef = useRef<HTMLDivElement | null>(null);
  const undoToast = useRef<string | number | null>(null);
  /** The empty cell a new gift was asked for, so it lands there once it is made. */
  const pendingCell = useRef<{ personId: number; row: number } | null>(null);

  const [trayOpen, setTrayOpen] = useState(() => typeof window === "undefined" || window.innerWidth >= NARROW_SCREEN_PX);
  const [search, setSearch] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [editingGift, setEditingGift] = useState<Gift | null>(null);
  const [managingGroupId, setManagingGroupId] = useState<string | null>(null);
  const [addGiftFor, setAddGiftFor] = useState<Person | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Press and hold to drag on touch screens, so a swipe across a gift still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } })
  );

  const giftsById = useMemo(() => new Map(gifts.map((g) => [g.id, g])), [gifts]);
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const columns = useMemo(
    () => board.personIds.map((id) => peopleById.get(id)).filter((p): p is Person => !!p),
    [board.personIds, peopleById]
  );
  const items = useMemo(() => buildBoardItems(board, gifts), [board, gifts]);
  const rowCount = useMemo(() => boardRowCount(board), [board]);

  const { cellItems, allItems, placedIds, totals } = useMemo(() => {
    const cells = new Map<string, MatchDisplayItem>();
    const all = new Map(items.itemsById);
    const placed = new Set<string>();
    const sums = new Map<number, { count: number; value: number }>();
    const onBoard = new Set(board.personIds);
    for (const slot of board.slots) {
      if (!onBoard.has(slot.person_id)) continue;
      const item = slotItem(slot, items, board.groupings, giftsById);
      if (!item) continue;
      cells.set(`${slot.person_id}:${slot.row_index}`, item);
      all.set(item.id, item);
      placed.add(item.id);
      const sum = sums.get(slot.person_id) ?? { count: 0, value: 0 };
      sums.set(slot.person_id, { count: sum.count + 1, value: sum.value + item.cost });
    }
    return { cellItems: cells, allItems: all, placedIds: placed, totals: sums };
  }, [board, giftsById, items]);

  const unplaced = useMemo(() => {
    const map = new Map<number, MatchDisplayItem[]>();
    items.itemsByPerson.forEach((list, personId) =>
      map.set(
        personId,
        list.filter((item) => !placedIds.has(item.id))
      )
    );
    return map;
  }, [items, placedIds]);

  const offBoard = useMemo(
    () =>
      [...items.offBoardCounts]
        .map(([id, count]) => ({ person: peopleById.get(id), count }))
        .filter((entry): entry is { person: Person; count: number } => !!entry.person)
        .sort((a, b) => b.count - a.count || a.person.name.localeCompare(b.person.name)),
    [items.offBoardCounts, peopleById]
  );
  const candidates = useMemo(
    () => people.filter((person) => !board.personIds.includes(person.id)),
    [board.personIds, people]
  );
  const room = MATCH_MAX_PEOPLE - board.personIds.length;

  const describe = useCallback(
    (item: MatchDisplayItem) => {
      const members = item.giftIds.map((id) => giftsById.get(id)).filter((g): g is Gift => !!g);
      return {
        done: members.length > 0 && members.every((g) => isGiftComplete(g, statuses)),
        statusName: item.kind === "gift" ? members[0]?.gift_status?.name : undefined,
      };
    },
    [giftsById, statuses]
  );

  const pickedItem = pickedId ? (allItems.get(pickedId) ?? null) : null;
  const dragItem = dragId ? (allItems.get(dragId) ?? null) : null;
  const activeItem = dragItem ?? pickedItem;
  const placing: Placing | null = activeItem
    ? { item: activeItem, placed: placedIds.has(activeItem.id), dragging: !!dragItem, target: dragItem ? dropTarget : null }
    : null;
  const ownerName = (item: MatchDisplayItem) => peopleById.get(item.personId)?.name ?? "their";

  /** Every board change goes through here, so a stale Undo toast never outlives the change it offered to undo. */
  const change = useCallback(
    (fn: (board: BoardState) => BoardState) => {
      if (undoToast.current !== null) {
        toast.dismiss(undoToast.current);
        undoToast.current = null;
      }
      return update(fn);
    },
    [update]
  );

  const place = useCallback(
    (item: MatchDisplayItem, target: DropTarget) => {
      const wasPlaced = placedIds.has(item.id);
      change((b) => {
        if (target.kind === "append") return appendItem(b, item, target.row);
        return wasPlaced ? moveItem(b, item, target.row) : insertItem(b, item, target.row);
      });
      setPickedId(null);
    },
    [change, placedIds]
  );

  // Rows that have scrolled out of sight still have a rectangle, so only take
  // a row when the pointer is over the visible board, below its sticky header.
  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      const pointer = args.pointerCoordinates;
      if (!pointer) return [];
      const hits = pointerWithin(args);
      const tray = hits.find((hit) => hit.id === "tray");
      if (tray) return [tray];
      const area = viewportRef.current?.getBoundingClientRect();
      const header = headerRef.current?.getBoundingClientRect();
      if (!area) return [];
      const top = Math.max(area.top, header?.bottom ?? area.top);
      const inside = pointer.x >= area.left && pointer.x <= area.right && pointer.y >= top && pointer.y <= area.bottom;
      return inside ? hits : [];
    },
    [viewportRef]
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setPickedId(null);
    setDropTarget(null);
    setDragId(String(event.active.id));
  }, []);

  const handleDragOver = useCallback((event: DragOverEvent) => {
    const target = parseDropId(event.over?.id);
    setDropTarget(target && target !== "tray" ? target : null);
  }, []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const item = allItems.get(String(event.active.id));
      const target = parseDropId(event.over?.id);
      setDragId(null);
      setDropTarget(null);
      if (!item || !target) return;
      if (target === "tray") change((b) => unplaceItem(b, item));
      else place(item, target);
    },
    [allItems, change, place]
  );

  const handleDragCancel = useCallback(() => {
    setDragId(null);
    setDropTarget(null);
  }, []);

  const handlePick = useCallback(
    (item: MatchDisplayItem) => {
      if (pickedId === item.id) {
        setPickedId(null);
        return;
      }
      setPickedId(item.id);
      // On a phone the tray covers the board, so get it out of the way to place the gift.
      if (window.innerWidth < NARROW_SCREEN_PX) setTrayOpen(false);
    },
    [pickedId]
  );

  const openItem = useCallback(
    (item: MatchDisplayItem) => {
      if (item.kind === "group") setManagingGroupId(item.groupId ?? null);
      else setEditingGift(giftsById.get(item.giftIds[0]) ?? null);
    },
    [giftsById]
  );

  const handleCombine = (target: MatchDisplayItem) => {
    if (!pickedItem) return;
    const groupId = newId();
    change((b) => ({ ...b, ...combineItems(b.slots, b.groupings, pickedItem, target, groupId) }));
    setPickedId(null);
    undoToast.current = toast.success(`Bundled ${target.name} and ${pickedItem.name}`, {
      duration: UNDO_TOAST_MS,
      action: { label: "Undo", onClick: undo },
    });
  };

  const splitGroup = useCallback(
    (groupId: string) => {
      change((b) => ({
        ...b,
        slots: b.slots.filter((s) => s.group_key !== groupId),
        groupings: b.groupings.filter((g) => g.id !== groupId),
      }));
      setPickedId(null);
    },
    [change]
  );

  const renameGroup = useCallback(
    (groupId: string) => {
      const group = board.groupings.find((g) => g.id === groupId);
      if (!group) return;
      const label = window.prompt("Bundle name", group.label)?.trim();
      if (!label || label === group.label) return;
      change((b) => ({ ...b, groupings: b.groupings.map((g) => (g.id === groupId ? { ...g, label } : g)) }));
    },
    [board.groupings, change]
  );

  const removeGiftFromGroup = useCallback(
    (groupId: string, giftId: number) => {
      change((b) => {
        const group = b.groupings.find((g) => g.id === groupId);
        if (!group) return b;
        // A bundle of two dissolves; both gifts go back to the tray.
        if (group.gift_ids.length <= 2) {
          return {
            ...b,
            slots: b.slots.filter((s) => s.group_key !== groupId),
            groupings: b.groupings.filter((g) => g.id !== groupId),
          };
        }
        return {
          ...b,
          groupings: b.groupings.map((g) =>
            g.id === groupId ? { ...g, gift_ids: g.gift_ids.filter((id) => id !== giftId) } : g
          ),
        };
      });
    },
    [change]
  );

  const handleGiftUpdated = useCallback(
    (updated: Gift) => {
      const next = gifts.map((g) => (g.id === updated.id ? updated : g));
      onGiftsChange(next);
      // If it is now for someone else, it leaves this column and waits in their tray.
      change((b) => pruneBoard(b, next));
    },
    [change, gifts, onGiftsChange]
  );

  const handleGiftCreated = useCallback(
    (created: Gift) => {
      onGiftsChange([created, ...gifts.filter((g) => g.id !== created.id)]);
      const cell = pendingCell.current;
      const onlyFor = created.recipients.length === 1 ? created.recipients[0].id : null;
      if (cell && onlyFor === cell.personId) {
        change((b) => insertItem(b, giftItem(created, cell.personId), cell.row));
        // "Save and add another" puts the next one underneath.
        pendingCell.current = { ...cell, row: cell.row + 1 };
      }
    },
    [change, gifts, onGiftsChange]
  );

  const handlePersonCreated = useCallback(
    (person: Person) => onPeopleChange([...people, person]),
    [onPeopleChange, people]
  );

  const openAddGift = useCallback((person: Person, row?: number) => {
    pendingCell.current = row === undefined ? null : { personId: person.id, row };
    setAddGiftFor(person);
  }, []);

  const handleAddPeople = useCallback(
    (ids: number[]) => {
      if (ids.length > room) toast.info(`A board holds ${MATCH_MAX_PEOPLE} people. Added the first ${Math.max(0, room)}.`);
      change((b) => addPeople(b, ids));
    },
    [change, room]
  );

  const handleAddSection = useCallback(
    (row: number) => {
      change((b) => addSection(b, row, newId()));
    },
    [change]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A dialog or menu on top takes its own keys; Escape there closes it, not the pick.
      // Radix marks the Escape it used as handled, and has often unmounted by the time we run.
      if (event.defaultPrevented || document.querySelector("[role='dialog'], [role='menu']")) return;
      if (event.key === "Escape") {
        setPickedId(null);
        return;
      }
      if (isTypingTarget(event.target)) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [redo, undo]);

  const managingGroup = managingGroupId ? board.groupings.find((g) => g.id === managingGroupId) : undefined;
  const managingItem = managingGroup ? groupItem(managingGroup, managingGroup.person_id, giftsById) : null;
  const sectionRow = nextSectionRow(board);
  const withGifts = offBoard.map((entry) => entry.person.id);

  // What a screen reader hears during a drag. The defaults read out raw ids.
  const spoken = (id: string | number) => allItems.get(String(id))?.name ?? "the gift";
  const spokenTarget = (activeId: string | number, overId: string | number | undefined) => {
    const target = parseDropId(overId);
    const item = allItems.get(String(activeId));
    if (!target) return null;
    if (target === "tray") return "the gift tray";
    const owner = item ? ownerName(item) : "their";
    return target.kind === "append"
      ? `a new row at the end of a section in ${owner}'s column`
      : `row ${target.row + 1} of ${owner}'s column`;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${spoken(active.id)}.`,
    onDragOver: ({ active, over }) => {
      const where = spokenTarget(active.id, over?.id);
      return where ? `${spoken(active.id)} is over ${where}.` : `${spoken(active.id)} is not over a row.`;
    },
    onDragEnd: ({ active, over }) => {
      const where = spokenTarget(active.id, over?.id);
      return where ? `${spoken(active.id)} was dropped on ${where}.` : `${spoken(active.id)} was put back.`;
    },
    onDragCancel: ({ active }) => `Stopped moving ${spoken(active.id)}.`,
  };

  return (
    <DndContext
      id="match-canvas"
      accessibility={{ announcements }}
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="fixed inset-0 z-40 flex flex-col bg-background text-foreground">
        <CanvasToolbar
          holidayName={holiday.name}
          backHref={`/holidays/${holiday.id}`}
          exitHref={`/match/${holiday.id}`}
          trayOpen={trayOpen}
          onToggleTray={() => setTrayOpen((open) => !open)}
          saveStatus={saveStatus}
          onRetrySave={retry}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
          zoom={zoom}
          onZoomIn={zoomIn}
          onZoomOut={zoomOut}
          onResetZoom={resetZoom}
          onFit={fit}
          canAddSection={columns.length > 0 && canAddSection(board, sectionRow)}
          onAddSection={() => handleAddSection(sectionRow)}
        />

        <div className="relative flex min-h-0 flex-1">
          {trayOpen && (
            <div className="flex max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-30 max-md:shadow-xl">
              <CanvasTray
                columns={columns}
                unplaced={unplaced}
                offBoard={offBoard}
                sharedGifts={items.sharedGifts}
                unassignedGifts={items.unassignedGifts}
                search={search}
                onSearchChange={setSearch}
                placing={placing}
                pickedId={pickedId}
                canAddPeople={room > 0}
                describe={describe}
                onPick={handlePick}
                onOpen={openItem}
                onCombine={handleCombine}
                onPlaceAll={(person) => change((b) => placeAll(b, unplaced.get(person.id) ?? []))}
                onAddGift={openAddGift}
                onAddPeople={handleAddPeople}
                onEditGift={setEditingGift}
              />
            </div>
          )}

          <div
            ref={viewportRef}
            onPointerDown={onPointerDown}
            aria-label="Matching board"
            role="region"
            className={`min-w-0 flex-1 overflow-auto overscroll-contain bg-background [background-attachment:local] [background-image:radial-gradient(circle,var(--border)_1px,transparent_1px)] [background-size:20px_20px] ${
              panning ? "cursor-grabbing select-none" : ""
            }`}
          >
            {/* Padding lives inside the scroller: on the scroller itself it would inset the sticky header and row numbers. */}
            <div className={`w-max min-w-full p-4 sm:p-6 ${pickedItem ? "pb-28" : ""}`}>
            {columns.length === 0 ? (
              <div className="mx-auto mt-10 max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-sm">
                <Users aria-hidden className="mx-auto mb-3 size-10 text-muted-foreground" />
                <h2 className="text-lg font-semibold text-foreground">Who are you matching gifts for?</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Each person gets a column. Drag their gifts in from the side and line them up row by row.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {withGifts.length > 0 && (
                    <Button onClick={() => handleAddPeople(withGifts)}>
                      Add everyone with gifts ({Math.min(withGifts.length, MATCH_MAX_PEOPLE)})
                    </Button>
                  )}
                  <AddPersonPopover
                    people={candidates}
                    giftCounts={items.offBoardCounts}
                    room={room}
                    onAdd={handleAddPeople}
                    className="inline-flex h-9 items-center gap-2 rounded-md border border-input px-4 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  />
                </div>
                {people.length === 0 && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Add people to your gift list first, then come back to match their gifts.
                  </p>
                )}
              </div>
            ) : (
              <CanvasBoard
                boardRef={boardRef}
                headerRef={headerRef}
                zoom={zoom}
                columns={columns}
                rowCount={rowCount}
                sections={board.sections}
                cellItems={cellItems}
                totals={totals}
                placing={placing}
                pickedId={pickedId}
                describe={describe}
                canAddSection={(row) => canAddSection(board, row)}
                addPerson={
                  <AddPersonPopover people={candidates} giftCounts={items.offBoardCounts} room={room} onAdd={handleAddPeople} />
                }
                onPick={handlePick}
                onOpen={openItem}
                onPlace={(target) => pickedItem && place(pickedItem, target)}
                onAddGift={openAddGift}
                onMovePerson={(personId, by) => change((b) => movePerson(b, personId, by))}
                onRemovePerson={(personId) => change((b) => removePerson(b, personId))}
                onInsertRowAbove={(row) => change((b) => insertRowAbove(b, row))}
                onInsertRowBelow={(row) => change((b) => insertRowBelow(b, row))}
                onRemoveRow={(row) => change((b) => removeRow(b, row))}
                onAddSection={handleAddSection}
                onRenameSection={(id, title) => change((b) => renameSection(b, id, title))}
                onRemoveSection={(id) => change((b) => removeSection(b, id))}
              />
            )}
            </div>
          </div>
        </div>

        {pickedItem && !dragItem && (
          <div
            role="status"
            aria-label="Picked-up gift"
            className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-violet-500/40 bg-card px-4 py-3 shadow-lg"
          >
            <p className="min-w-[12rem] flex-1 text-sm text-foreground">
              <span className="font-medium">{pickedItem.name}</span> is picked up. Choose a row in{" "}
              {ownerName(pickedItem)}&apos;s column to {placedIds.has(pickedItem.id) ? "move it there" : "put it there"}.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {pickedItem.kind === "group" && pickedItem.groupId ? (
                <>
                  <Button variant="outline" size="sm" onClick={() => openItem(pickedItem)}>
                    Open bundle
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => renameGroup(pickedItem.groupId!)}>
                    Rename
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => splitGroup(pickedItem.groupId!)}>
                    Split
                  </Button>
                </>
              ) : (
                <Button variant="outline" size="sm" onClick={() => openItem(pickedItem)}>
                  Details
                </Button>
              )}
              {placedIds.has(pickedItem.id) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    change((b) => unplaceItem(b, pickedItem));
                    setPickedId(null);
                  }}
                >
                  Back to tray
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setPickedId(null)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>

      <DragOverlay dropAnimation={null}>
        {dragItem && (
          <div className="flex max-w-[16rem] items-center gap-2 rounded-lg border border-violet-400 bg-violet-600 px-3 py-2 text-sm text-primary-foreground shadow-lg">
            {dragItem.kind === "group" && <Layers aria-hidden className="size-4 shrink-0" />}
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 break-words font-medium">{dragItem.name}</span>
              <span className="block truncate text-xs opacity-90">For {ownerName(dragItem)}</span>
            </span>
            {dragItem.cost > 0 && <span className="shrink-0 tabular-nums">{formatCost(dragItem.cost)}</span>}
          </div>
        )}
      </DragOverlay>

      <GroupManageModal
        open={!!managingItem}
        onOpenChange={(open) => !open && setManagingGroupId(null)}
        item={managingItem}
        gifts={gifts}
        onRemoveGiftFromGroup={removeGiftFromGroup}
      />

      <SharedGiftEditDialog
        gift={editingGift}
        people={people}
        statuses={statuses}
        open={!!editingGift}
        onOpenChange={(open) => !open && setEditingGift(null)}
        onGiftUpdated={handleGiftUpdated}
        onPersonCreated={handlePersonCreated}
      />

      <AddGiftForPersonDialog
        person={addGiftFor}
        people={people}
        onPersonCreated={handlePersonCreated}
        holidayId={holiday.id}
        statuses={statuses}
        open={!!addGiftFor}
        onOpenChange={(open) => {
          if (open) return;
          setAddGiftFor(null);
          pendingCell.current = null;
        }}
        onGiftCreated={handleGiftCreated}
      />
    </DndContext>
  );
}
