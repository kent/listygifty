"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Gift, GiftStatus, Holiday, MatchArrangement, Person } from "@niftygifty/types";
import { useAuth } from "@/contexts/auth-context";
import { signInUrlForCurrentPage } from "@/lib/sign-in-redirect";
import {
  giftStatusesService,
  giftsService,
  holidaysService,
  matchArrangementsService,
  peopleService,
} from "@/services";

/**
 * Everything gift matching needs for one list. The grid view and the canvas
 * both read it, and both save to the same arrangement.
 */
export function useMatchData(holidayId: number) {
  const { isAuthenticated, isLoading: authLoading, user, signOut } = useAuth();
  const router = useRouter();

  const [holiday, setHoliday] = useState<Holiday | null>(null);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [statuses, setStatuses] = useState<GiftStatus[]>([]);
  const [arrangement, setArrangement] = useState<MatchArrangement | null>(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push(signInUrlForCurrentPage());
    }
  }, [authLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated || !holidayId) return;

    async function loadData() {
      try {
        const [holidayData, giftsData, peopleData, statusesData, arrangementsData] = await Promise.all([
          holidaysService.getById(holidayId),
          giftsService.getAll({ holidayId }),
          peopleService.getAll(),
          giftStatusesService.getAll(),
          matchArrangementsService.getByHoliday(holidayId),
        ]);
        setHoliday(holidayData);
        setGifts(giftsData);
        setPeople(peopleData);
        setStatuses(statusesData);
        setArrangement(arrangementsData[0] || null);
      } catch {
        setError("Failed to load data. Please try again.");
      } finally {
        setDataLoading(false);
      }
    }

    loadData();
  }, [isAuthenticated, holidayId]);

  return {
    user,
    signOut,
    loading: authLoading || dataLoading,
    error,
    holiday,
    gifts,
    setGifts,
    people,
    setPeople,
    statuses,
    arrangement,
    setArrangement,
  };
}
