"use client";

import { parseCalendarDate } from "@/lib/dates";

import { useParams } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/layout";
import { MatchWorkspace } from "@/components/match";
import { Button } from "@/components/ui/button";
import { useMatchData } from "@/hooks/use-match-data";
import { ArrowLeft, Calendar, LayoutGrid } from "lucide-react";

function getHolidayIcon(icon?: string | null) {
  const icons: Record<string, string> = {
    christmas: "🎄",
    hanukkah: "🕎",
    diwali: "🪔",
    easter: "🐰",
    birthday: "🎂",
    thanksgiving: "🦃",
    valentines: "💝",
    mothers_day: "💐",
    fathers_day: "👔",
  };
  return icon ? icons[icon] || "🎁" : "🎁";
}

export default function MatchPage() {
  const params = useParams();
  const holidayId = Number(params.holidayId);
  const {
    user,
    signOut,
    loading,
    error,
    holiday,
    gifts,
    setGifts,
    people,
    setPeople,
    statuses,
    arrangement,
    setArrangement,
  } = useMatchData(holidayId);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-violet-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (error || !holiday) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-700 dark:text-red-400 mb-4">{error || "Gift list not found"}</p>
          <Link href="/holidays">
            <Button>Back to Gift Lists</Button>
          </Link>
        </div>
      </div>
    );
  }

  const icon = getHolidayIcon(holiday.icon);
  const formattedDate = holiday.date
    ? parseCalendarDate(holiday.date).toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-violet-500/5 dark:from-violet-900/10 via-transparent to-transparent" />

      <AppHeader user={user} onSignOut={signOut} />

      <main className="relative z-10 container mx-auto px-4 py-8">
        <div className="mb-8">
          <Link
            href={`/holidays/${holidayId}`}
            className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-4 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to {holiday.name}
          </Link>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-3xl">
              {icon}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Gift Matching</h1>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                <Calendar className="h-4 w-4" />
                <span>{formattedDate}</span>
              </div>
            </div>
            {/* The same arrangement on a full-screen board: more people, more rows, sections. */}
            <Button asChild>
              <Link href={`/match/${holidayId}/canvas`}>
                <LayoutGrid className="h-4 w-4" />
                Open canvas
              </Link>
            </Button>
          </div>
        </div>

        <MatchWorkspace
          holidayId={holidayId}
          gifts={gifts}
          people={people}
          statuses={statuses}
          arrangement={arrangement}
          onArrangementChange={setArrangement}
          onGiftsChange={setGifts}
          onPeopleChange={setPeople}
        />
      </main>
    </div>
  );
}
