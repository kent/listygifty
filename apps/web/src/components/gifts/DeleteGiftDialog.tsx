"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Gift } from "@niftygifty/types";

interface DeleteGiftDialogProps {
  /** The gift waiting on a yes or no. `null` keeps the dialog closed. */
  gift: Gift | null;
  onCancel: () => void;
  onConfirm: (gift: Gift) => void;
}

const nameList = new Intl.ListFormat("en", { style: "long", type: "conjunction" });
const formatNameList = (names: string[]) => nameList.format(names);

export function DeleteGiftDialog({ gift, onCancel, onConfirm }: DeleteGiftDialogProps) {
  // A gift for several people sits under each of them, and one delete removes it for all.
  const sharedWith = gift && gift.recipients.length > 1 ? gift.recipients.map((person) => person.name) : null;

  return (
    <AlertDialog
      open={gift !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete gift?</AlertDialogTitle>
          <AlertDialogDescription>
            {gift?.name
              ? `This will permanently remove "${gift.name}" from this gift list.`
              : "This will permanently remove this gift from the list."}
            {sharedWith && ` It is for ${formatNameList(sharedWith)}, so it will be removed for each of them.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (gift) onConfirm(gift);
            }}
            className="bg-red-600 hover:bg-red-700 focus-visible:ring-red-500"
          >
            Delete Gift
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
