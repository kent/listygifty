"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { MatchCanvas } from "@/components/match";
import { Button } from "@/components/ui/button";
import { useMatchData } from "@/hooks/use-match-data";

export default function MatchCanvasPage() {
  const params = useParams();
  const holidayId = Number(params.holidayId);
  const { loading, error, holiday, gifts, setGifts, people, setPeople, statuses, arrangement, setArrangement } =
    useMatchData(holidayId);

  if (loading) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-background">
        <div
          role="status"
          aria-label="Loading the matching canvas"
          className="h-8 w-8 animate-spin rounded-full border-4 border-violet-500 border-t-transparent"
        />
      </div>
    );
  }

  if (error || !holiday) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-background">
        <div className="text-center">
          <p className="mb-4 text-red-700 dark:text-red-400">{error || "Gift list not found"}</p>
          <Link href="/holidays">
            <Button>Back to Gift Lists</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <MatchCanvas
      holiday={holiday}
      gifts={gifts}
      people={people}
      statuses={statuses}
      arrangement={arrangement}
      onArrangementChange={setArrangement}
      onGiftsChange={setGifts}
      onPeopleChange={setPeople}
    />
  );
}
