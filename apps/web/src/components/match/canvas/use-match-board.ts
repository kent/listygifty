"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import type { Gift, MatchArrangement } from "@niftygifty/types";
import { matchArrangementsService } from "@/services";
import { boardFromArrangement, pruneBoard, withFreshSlotIds, type BoardState } from "../match-board";
import { toSlotPayload } from "../match-slots";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

const HISTORY_LIMIT = 50;

interface UseMatchBoardOptions {
  holidayId: number;
  arrangement: MatchArrangement | null;
  /** The list's gifts when the canvas opens, to leave out rows whose gift has gone or moved. */
  gifts: Gift[];
  onArrangementChange?: (arrangement: MatchArrangement) => void;
}

/**
 * The canvas's board, saved as it changes. Saves run one at a time so the API
 * sees them in order; a save that a newer change has overtaken is skipped, and
 * only the newest response is applied, so an old answer can't undo a new edit.
 */
export function useMatchBoard({ holidayId, arrangement, gifts, onArrangementChange }: UseMatchBoardOptions) {
  const [board, setBoard] = useState<BoardState>(() => pruneBoard(boardFromArrangement(arrangement), gifts));
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [history, setHistory] = useState<{ past: BoardState[]; future: BoardState[] }>({ past: [], future: [] });

  // Handlers read the board from here, so two changes in one tick build on each other.
  const boardRef = useRef(board);
  const historyRef = useRef(history);
  const arrangementId = useRef<number | null>(arrangement?.id ?? null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveSeq = useRef(0);

  const show = useCallback((next: BoardState) => {
    boardRef.current = next;
    setBoard(next);
  }, []);

  const remember = useCallback((next: { past: BoardState[]; future: BoardState[] }) => {
    historyRef.current = next;
    setHistory(next);
  }, []);

  const save = useCallback(
    (next: BoardState) => {
      const seq = ++saveSeq.current;
      // Nothing to keep until the board has a column.
      if (arrangementId.current === null && next.personIds.length === 0) {
        setSaveStatus("idle");
        return;
      }
      setSaveStatus("saving");

      const run = async () => {
        if (seq !== saveSeq.current) return;
        try {
          arrangementId.current ??= (
            await matchArrangementsService.create({ holiday_id: holidayId, person_ids: next.personIds })
          ).id;
          const result = await matchArrangementsService.update(arrangementId.current, {
            person_ids: next.personIds,
            slots: toSlotPayload(next.slots),
            groupings: next.groupings,
            sections: next.sections,
          });
          onArrangementChange?.(result);
          if (seq !== saveSeq.current) return;
          // Take the saved rows so later changes carry their ids.
          show({ ...boardRef.current, slots: result.slots, groupings: result.groupings ?? [] });
          setSaveStatus("saved");
        } catch {
          if (seq !== saveSeq.current) return;
          setSaveStatus("error");
          toast.error("Couldn't save the board. Your changes are still on screen.", {
            action: { label: "Try again", onClick: () => save(boardRef.current) },
          });
        }
      };

      saveQueue.current = saveQueue.current.then(run);
    },
    [holidayId, onArrangementChange, show]
  );

  /** Applies a change. Returns false when `change` left the board as it was. */
  const update = useCallback(
    (change: (board: BoardState) => BoardState): boolean => {
      const before = boardRef.current;
      const next = change(before);
      if (next === before) return false;
      remember({ past: [...historyRef.current.past, before].slice(-HISTORY_LIMIT), future: [] });
      show(next);
      save(next);
      return true;
    },
    [remember, save, show]
  );

  const undo = useCallback(() => {
    const { past, future } = historyRef.current;
    const previous = past[past.length - 1];
    if (!previous) return;
    remember({ past: past.slice(0, -1), future: [boardRef.current, ...future] });
    const next = withFreshSlotIds(previous);
    show(next);
    save(next);
  }, [remember, save, show]);

  const redo = useCallback(() => {
    const { past, future } = historyRef.current;
    const following = future[0];
    if (!following) return;
    remember({ past: [...past, boardRef.current], future: future.slice(1) });
    const next = withFreshSlotIds(following);
    show(next);
    save(next);
  }, [remember, save, show]);

  const retry = useCallback(() => save(boardRef.current), [save]);

  return {
    board,
    update,
    undo,
    redo,
    retry,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    saveStatus,
  };
}
