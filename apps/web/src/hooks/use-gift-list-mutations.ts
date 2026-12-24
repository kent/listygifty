"use client";

import { useCallback, useLayoutEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { CreateGiftRequest, Gift, GiftStatus } from "@niftygifty/types";
import { useAuth } from "@/contexts/auth-context";
import { captureWebEvent } from "@/lib/analytics";
import { giftsService } from "@/services";

export type GiftUpdatePayload = Partial<CreateGiftRequest["gift"]>;
export type GiftUpdateOptions = { source?: string };

interface UseGiftListMutationsOptions {
  /** The whole list, not a filtered slice: every change is written back against it. */
  gifts: Gift[];
  statuses: GiftStatus[];
  holidayId?: number;
  onGiftsChange: (gifts: Gift[]) => void;
}

/**
 * Editing and deleting a gift on a gift list. The change shows at once and is
 * put back if the server refuses it. The table and the Advanced view share it.
 */
export function useGiftListMutations({ gifts, statuses, holidayId, onGiftsChange }: UseGiftListMutationsOptions) {
  const [isPending, startTransition] = useTransition();
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const { refreshBillingStatus } = useAuth();

  // Saves finish after later renders, so they read the list as it is by then.
  const giftsRef = useRef(gifts);
  const onGiftsChangeRef = useRef(onGiftsChange);
  useLayoutEffect(() => {
    giftsRef.current = gifts;
    onGiftsChangeRef.current = onGiftsChange;
  });
  // Quick clicks on one gift can answer out of order. Only the latest answer counts.
  const updateVersions = useRef(new Map<number, number>());

  const refreshGiftList = useCallback(async () => {
    const refreshed = await giftsService.getAll(holidayId ? { holidayId } : undefined);
    return holidayId ? refreshed.filter((gift) => gift.holiday_id === holidayId) : refreshed;
  }, [holidayId]);

  // After a failed save the list on screen may be wrong in ways one gift can't
  // show, so reload it. If that fails too, the caller's own undo still stands.
  const reloadAfterFailure = useCallback(async () => {
    try {
      onGiftsChangeRef.current(await refreshGiftList());
    } catch {
      // Offline, most likely. Nothing more to do until the next change.
    }
  }, [refreshGiftList]);

  const updateGift = useCallback(
    (id: number, updates: GiftUpdatePayload, options: GiftUpdateOptions = {}) => {
      const currentGift = giftsRef.current.find((gift) => gift.id === id);
      if (!currentGift) return;
      const previousStatusId = currentGift.gift_status_id;
      const isStatusChange =
        updates.gift_status_id !== undefined && updates.gift_status_id !== previousStatusId;

      const optimisticGift: Gift = { ...currentGift };
      if (updates.name !== undefined) optimisticGift.name = updates.name;
      if (updates.gift_status_id !== undefined) {
        optimisticGift.gift_status_id = updates.gift_status_id;
        optimisticGift.gift_status =
          statuses.find((status) => status.id === updates.gift_status_id) || currentGift.gift_status;
      }
      if (updates.cost !== undefined) optimisticGift.cost = updates.cost?.toString() ?? null;
      if (updates.location !== undefined) optimisticGift.location = updates.location?.trim() || null;

      const replaceGift = (next: Gift) =>
        onGiftsChangeRef.current(giftsRef.current.map((gift) => (gift.id === id ? next : gift)));
      replaceGift(optimisticGift);

      const version = (updateVersions.current.get(id) ?? 0) + 1;
      updateVersions.current.set(id, version);
      const isLatest = () => updateVersions.current.get(id) === version;

      startTransition(async () => {
        try {
          const updated = await giftsService.update(id, updates);
          if (isLatest()) replaceGift(updated);
          if (isStatusChange) {
            captureWebEvent("gift_status_changed", {
              from_status_id: previousStatusId,
              gift_id: updated.id,
              holiday_id: updated.holiday_id,
              source: options.source || "gift_grid",
              to_status_id: updated.gift_status_id,
            });
          }
        } catch {
          if (!isLatest()) return;
          replaceGift(currentGift);
          toast.error("Couldn't save that change. Please try again.");
          await reloadAfterFailure();
        }
      });
    },
    [statuses, reloadAfterFailure]
  );

  const deleteGift = useCallback(
    (id: number) => {
      const removed = giftsRef.current.find((gift) => gift.id === id);
      if (!removed) return;
      setDeletingId(id);
      onGiftsChangeRef.current(giftsRef.current.filter((gift) => gift.id !== id));

      startTransition(async () => {
        try {
          await giftsService.delete(id);
        } catch {
          if (!giftsRef.current.some((gift) => gift.id === id)) {
            onGiftsChangeRef.current([...giftsRef.current, removed]);
          }
          toast.error("Couldn't delete that gift. Please try again.");
          await reloadAfterFailure();
          setDeletingId(null);
          return;
        }
        updateVersions.current.delete(id);
        setDeletingId(null);
        toast.success("Gift deleted");
        // A deleted gift frees a spot on the free plan.
        await refreshBillingStatus();
      });
    },
    [refreshBillingStatus, reloadAfterFailure]
  );

  return { updateGift, deleteGift, deletingId, isPending, refreshGiftList };
}
