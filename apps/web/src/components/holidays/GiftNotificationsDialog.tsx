"use client";

import { useState } from "react";
import { Bell, Check } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { holidaysService } from "@/services";
import { humanizeError } from "@/lib/error-message";
import type { GiftNotificationSetting, Holiday } from "@niftygifty/types";

const GIFT_NOTIFICATION_OPTIONS: { value: GiftNotificationSetting; label: string; detail: string }[] = [
  { value: "daily", label: "Daily digest", detail: "Include new gifts from this list in my evening email" },
  { value: "off", label: "Off", detail: "Don't email me about this list" },
];

interface GiftNotificationsDialogProps {
  holiday: Holiday;
  onUpdated: (holiday: Holiday) => void;
}

/** Your own email settings for this list: the morning status, and new gifts on a shared list. */
export function GiftNotificationsDialog({ holiday, onUpdated }: GiftNotificationsDialogProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<GiftNotificationSetting | "status" | null>(null);
  const current = holiday.gift_notifications === "off" ? "off" : "daily";
  const dailyStatus = holiday.daily_status_email === true;
  const shared = holiday.collaborator_count > 1;

  async function save(what: GiftNotificationSetting | "status", request: Promise<Holiday>, close: boolean) {
    setSaving(what);
    try {
      onUpdated(await request);
      toast.success("Notifications updated");
      if (close) setOpen(false);
    } catch (err) {
      toast.error(humanizeError(err, "Couldn't update notifications. Please try again."));
    } finally {
      setSaving(null);
    }
  }

  function choose(value: GiftNotificationSetting) {
    if (value === current || saving) return;
    void save(value, holidaysService.updateNotifications(holiday.id, value), true);
  }

  function toggleDailyStatus(enabled: boolean) {
    if (saving) return;
    void save("status", holidaysService.updateDailyStatusEmail(holiday.id, enabled), false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label="Notifications" className="gap-1.5 md:gap-2 flex-1 md:flex-none">
          <Bell className="h-4 w-4" />
          <span className="hidden sm:inline">Notifications</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Emails about {holiday.name}</DialogTitle>
          <DialogDescription>Only you see these settings.</DialogDescription>
        </DialogHeader>

        <label
          htmlFor="daily-status-email"
          className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3 cursor-pointer"
        >
          <div className="flex-1">
            <div className="font-medium text-slate-900 dark:text-white">Daily status email</div>
            <div className="text-sm text-slate-600 dark:text-slate-400">
              {holiday.date
                ? "Each morning for the last 20 days: what's left to buy, then what hasn't arrived, then what still needs wrapping."
                : "Each morning: what's left to buy and what hasn't arrived."}
            </div>
          </div>
          <Switch
            id="daily-status-email"
            checked={dailyStatus}
            disabled={saving !== null}
            onCheckedChange={toggleDailyStatus}
          />
        </label>

        {shared && (
          <div className="space-y-2">
            <div>
              <h3 className="font-medium text-slate-900 dark:text-white">New gift emails</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Get a recap of new gifts on {holiday.name}, including gifts you add.
              </p>
            </div>
            <div role="radiogroup" aria-label="New gift emails" className="space-y-2">
              {GIFT_NOTIFICATION_OPTIONS.map((option) => {
                const selected = option.value === current;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={saving !== null}
                    onClick={() => choose(option.value)}
                    className={`w-full flex items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                      selected
                        ? "border-violet-500 bg-violet-500/10"
                        : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900"
                    }`}
                  >
                    <div className="flex-1">
                      <div className="font-medium text-slate-900 dark:text-white">{option.label}</div>
                      <div className="text-sm text-slate-600 dark:text-slate-400">{option.detail}</div>
                    </div>
                    {selected && <Check className="h-4 w-4 text-violet-500" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
