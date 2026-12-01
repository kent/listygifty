import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Share } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  buildGiftPersonChips,
  filterGiftsByPerson,
  formatGiftPersonSummary,
  resolveGiftPersonFilter,
  sortGiftsByPerson,
  summarizeGifts,
  type GiftNotificationSetting,
  type GiftPersonFilter,
} from "@niftygifty/types";
import type { GiftListSettingsPage } from "@/components/GiftListSettingsSheet";
import { useAnalytics } from "@/lib/analytics";
import { formatCurrency } from "@/lib/formatters";
import { getSessionPersonFilter, setSessionPersonFilter } from "@/lib/gift-person-filter-session";
import { haptics } from "@/lib/haptics";
import { scheduleGiftListReminder } from "@/lib/notifications";
import { getMerchantLabel } from "@/lib/url";
import { useServices } from "@/lib/use-api";
import { useScreenActivity } from "@/lib/controllers/use-screen-activity";
import { useFocusResource } from "@/lib/controllers/use-focus-resource";
import {
  buildCreateHolidayPayload,
  buildHolidayTemplateFormValues,
  buildCreateGiftPayload,
  buildGiftFormValues,
  buildRepeatGiftCaptureValues,
  buildUpdateGiftPayload,
  EMPTY_GIFT_FORM_VALUES,
  EMPTY_HOLIDAY_FORM_VALUES,
  filterGifts,
  filterListsBySection,
  getListSectionCounts,
  getNextGiftStatus,
  getPurchasedGiftStatus,
  getPreferredGiftCaptureList,
  getResolvedGiftStatusId,
  sortGiftCaptureLists,
  giftFormHasChanges,
  isValidIsoDate,
  HOLIDAY_LIST_TEMPLATES,
  ListSection,
  parseOptionalDecimal,
  type HolidayListTemplateKey,
  type Gift,
  type GiftStatus,
  type Holiday,
  type HolidayCollaborator,
  type GiftFormValues,
  type HolidayFormValues,
} from "@/lib/models";

type GiftListDetailState = {
  holiday: Holiday | null;
  gifts: Gift[];
  statuses: GiftStatus[];
};

type NewGiftSaveMode = "done" | "another";
const LAST_CAPTURE_LIST_STORAGE_KEY = "listygifty:last-capture-list-id";

async function readClipboardText(): Promise<string | null> {
  const value = (await Clipboard.getStringAsync()).trim();
  return value.length > 0 ? value : null;
}

export function useGiftListsController() {
  const router = useRouter();
  const { holidays } = useServices();
  const [activeSection, setActiveSection] = useState<ListSection>("active");

  const resource = useFocusResource<Holiday[]>({
    errorMessage: "Failed to load gift lists",
    initialValue: [] as Holiday[],
    load: () => holidays.getAll(),
  });

  const sectionCounts = useMemo(() => getListSectionCounts(resource.data), [resource.data]);
  const filteredLists = useMemo(
    () => filterListsBySection(resource.data, activeSection),
    [resource.data, activeSection]
  );

  const openList = useCallback(
    (listId: number) => {
      router.push(`/(tabs)/lists/${listId}`);
    },
    [router]
  );

  const openNewList = useCallback(() => {
    router.push("/(tabs)/lists/new");
  }, [router]);

  const openQuickGift = useCallback(() => {
    router.push("/(tabs)/lists/gifts/new");
  }, [router]);

  const updateListFlag = useCallback(
    async (item: Holiday, changes: Partial<Pick<Holiday, "completed" | "archived">>) => {
      try {
        await holidays.update(item.id, changes);
        await haptics.success();
        resource.setData((current) =>
          current.map((list) => (list.id === item.id ? { ...list, ...changes } : list))
        );
      } catch (error) {
        console.error("Failed to update list", error);
        await haptics.error();
      }
    },
    [holidays, resource]
  );

  return {
    activeSection,
    error: resource.error,
    filteredLists,
    handleArchive: (item: Holiday) => updateListFlag(item, { archived: !item.archived }),
    handleComplete: (item: Holiday) => updateListFlag(item, { completed: !item.completed }),
    handlePressItem: (item: Holiday) => openList(item.id),
    loading: resource.loading,
    openQuickGift,
    openNewList,
    refreshing: resource.refreshing,
    retryLoad: resource.reload,
    sectionCounts,
    setActiveSection,
    totalLists: resource.data.length,
    triggerRefresh: resource.refresh,
  };
}

export function useGiftListDetailController() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { holidays, gifts, giftStatuses } = useServices();
  const track = useAnalytics();
  const holidayId = Number.parseInt(id ?? "", 10);
  const isValidHolidayId = Number.isFinite(holidayId);

  const [search, setSearch] = useState("");
  const [selectedStatusIds, setSelectedStatusIds] = useState<number[]>([]);
  const [personFilter, setPersonFilter] = useState<GiftPersonFilter>(() =>
    getSessionPersonFilter(holidayId)
  );
  const [showFilters, setShowFilters] = useState(false);
  const [settingsPage, setSettingsPage] = useState<GiftListSettingsPage | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [collaborators, setCollaborators] = useState<HolidayCollaborator[]>([]);
  const [shareLoading, setShareLoading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [schedulingReminder, setSchedulingReminder] = useState(false);
  const [savingGiftEmails, setSavingGiftEmails] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(search);

  const resource = useFocusResource<GiftListDetailState>({
    enabled: isValidHolidayId,
    errorMessage: "Failed to load gifts",
    initialValue: {
      holiday: null,
      gifts: [],
      statuses: [],
    } satisfies GiftListDetailState,
    key: holidayId,
    load: async () => {
      const [holiday, giftList, statuses] = await Promise.all([
        holidays.getById(holidayId),
        gifts.getAll({ holidayId }),
        giftStatuses.getAll(),
      ]);

      return {
        holiday,
        gifts: giftList,
        statuses,
      };
    },
  });

  const holiday = resource.data.holiday;
  const personChips = useMemo(() => buildGiftPersonChips(resource.data.gifts), [resource.data.gifts]);
  const activePersonFilter = resolveGiftPersonFilter(personChips, personFilter);
  const filteredGifts = useMemo(() => {
    const matching = filterGifts(resource.data.gifts, {
      search: deferredSearch,
      statusIds: selectedStatusIds,
    });
    return activePersonFilter === null
      ? sortGiftsByPerson(matching, personChips)
      : filterGiftsByPerson(matching, activePersonFilter);
  }, [activePersonFilter, deferredSearch, personChips, resource.data.gifts, selectedStatusIds]);
  const selectedPersonSummary = useMemo(() => {
    const chip = personChips.find((candidate) => candidate.key === activePersonFilter);
    return chip
      ? `${chip.name}: ${formatGiftPersonSummary(chip, (value) => formatCurrency(value) ?? "")}`
      : null;
  }, [activePersonFilter, personChips]);
  const giftSummary = useMemo(
    () => summarizeGifts(resource.data.gifts, resource.data.statuses),
    [resource.data.gifts, resource.data.statuses]
  );
  const hasActiveFilters =
    selectedStatusIds.length > 0 || search.trim().length > 0 || activePersonFilter !== null;
  const error = !isValidHolidayId ? "Invalid list ID" : resource.error;

  const loadShareData = useCallback(async () => {
    if (!holiday) {
      return;
    }

    setShareLoading(true);
    setShareError(null);

    try {
      const [shareData, collaboratorData] = await Promise.all([
        holidays.getShareLink(holiday.id),
        holidays.getCollaborators(holiday.id),
      ]);
      setShareUrl(shareData.share_url);
      setCollaborators(collaboratorData);
    } catch (shareLoadError) {
      console.error("Failed to load share data", shareLoadError);
      setShareError("Could not load sharing details.");
    } finally {
      setShareLoading(false);
    }
  }, [holiday, holidays]);

  const changePersonFilter = useCallback(
    (next: GiftPersonFilter) => {
      setPersonFilter(next);
      setSessionPersonFilter(holidayId, next);
    },
    [holidayId]
  );

  const selectPerson = useCallback(
    async (next: GiftPersonFilter) => {
      await haptics.selection();
      changePersonFilter(next);
    },
    [changePersonFilter]
  );

  const openAddGift = useCallback(() => {
    if (!isValidHolidayId) {
      return;
    }

    if (hasActiveFilters) {
      changePersonFilter(null);
      setSelectedStatusIds([]);
      setSearch("");
      setShowFilters(false);
    }

    router.push({
      pathname: "/(tabs)/lists/gifts/new",
      params: { holiday_id: holidayId.toString() },
    });
  }, [changePersonFilter, hasActiveFilters, holidayId, isValidHolidayId, router]);

  const openGift = useCallback(
    (giftId: number) => {
      if (!isValidHolidayId) {
        return;
      }

      router.push({
        pathname: "/(tabs)/lists/gifts/[giftId]",
        params: { giftId: giftId.toString(), holiday_id: holidayId.toString() },
      });
    },
    [holidayId, isValidHolidayId, router]
  );

  const deleteGift = useCallback(
    async (giftId: number) => {
      try {
        await gifts.delete(giftId);
        await haptics.success();
        resource.setData((current) => ({
          ...current,
          gifts: current.gifts.filter((gift) => gift.id !== giftId),
        }));
      } catch (deleteError) {
        console.error("Failed to delete gift", deleteError);
        await haptics.error();
      }
    },
    [gifts, resource]
  );

  const getNextStatusForGift = useCallback(
    (gift: Gift) => getNextGiftStatus(gift, resource.data.statuses),
    [resource.data.statuses]
  );

  const advanceGiftStatus = useCallback(
    async (giftId: number) => {
      const gift = resource.data.gifts.find((item) => item.id === giftId);
      if (!gift) {
        return;
      }

      const nextStatus = getNextGiftStatus(gift, resource.data.statuses);
      if (!nextStatus) {
        return;
      }

      try {
        const updatedGift = await gifts.update(giftId, { gift_status_id: nextStatus.id });
        resource.setData((current) => ({
          ...current,
          gifts: current.gifts.map((item) => (item.id === giftId ? updatedGift : item)),
        }));
        track("mobile_gift_status_changed", {
          from_status_id: gift.gift_status_id,
          gift_id: updatedGift.id,
          list_id: updatedGift.holiday_id,
          source: "list_detail_quick_action",
          to_status_id: nextStatus.id,
        });
        await haptics.success();
      } catch (statusError) {
        console.error("Failed to advance gift status", statusError);
        await haptics.error();
      }
    },
    [gifts, resource, track]
  );

  const trackGiftLinkOpen = useCallback(
    (gift: Gift, source: string) => {
      track("mobile_gift_link_opened", {
        gift_id: gift.id,
        list_id: gift.holiday_id,
        merchant: getMerchantLabel(gift.link),
        source,
      });
    },
    [track]
  );

  const openSettings = useCallback(() => {
    setSettingsPage("menu");
  }, []);

  const openStats = useCallback(() => {
    setSettingsPage("stats");
  }, []);

  const closeSettings = useCallback(() => {
    setSettingsPage(null);
  }, []);

  const openSharing = useCallback(() => {
    setSettingsPage("sharing");
    void loadShareData();
  }, [loadShareData]);

  const openGiftEmails = useCallback(() => {
    setSettingsPage("gift-emails");
  }, []);

  const { setData: setDetailData } = resource;
  const changeGiftEmails = useCallback(
    async (setting: GiftNotificationSetting) => {
      if (!holiday || savingGiftEmails || setting === (holiday.gift_notifications ?? "daily")) {
        return;
      }

      setSavingGiftEmails(true);
      try {
        const updated = await holidays.updateNotifications(holiday.id, setting);
        setDetailData((current) => ({ ...current, holiday: updated }));
        await haptics.success();
        setSettingsPage("menu");
      } catch (saveError) {
        console.error("Failed to update gift emails", saveError);
        await haptics.error();
        Alert.alert("Couldn't Save", "Could not update new gift emails for this list.");
      } finally {
        setSavingGiftEmails(false);
      }
    },
    [holiday, holidays, savingGiftEmails, setDetailData]
  );

  const handleNativeShare = useCallback(async () => {
    if (!shareUrl || !holiday) {
      return;
    }

    try {
      await Share.share({
        message: `Join my "${holiday.name}" gift list: ${shareUrl}`,
        url: shareUrl,
      });
      await haptics.selection();
    } catch (nativeShareError) {
      console.error("Failed to share link", nativeShareError);
    }
  }, [holiday, shareUrl]);

  const handleRegenerateLink = useCallback(async () => {
    if (!holiday?.is_owner) {
      return;
    }

    setRegenerating(true);
    setShareError(null);

    try {
      const data = await holidays.regenerateShareLink(holiday.id);
      setShareUrl(data.share_url);
      await haptics.success();
    } catch (regenerateError) {
      console.error("Failed to regenerate link", regenerateError);
      setShareError("Could not regenerate share link.");
      await haptics.error();
    } finally {
      setRegenerating(false);
    }
  }, [holiday, holidays]);

  const handleScheduleReminder = useCallback(async () => {
    if (!holiday || schedulingReminder) {
      return;
    }

    setSchedulingReminder(true);
    try {
      const notificationId = await scheduleGiftListReminder(holiday);
      if (notificationId) {
        track("mobile_list_reminder_scheduled", {
          list_id: holiday.id,
          source: "list_detail",
        });
        await haptics.success();
        Alert.alert("Reminder Scheduled", "Listy Gifty will remind you before this gift deadline.");
      } else {
        await haptics.warning();
        Alert.alert("No Reminder Scheduled", "This list needs a future date and notification permission.");
      }
    } catch (reminderError) {
      console.error("Failed to schedule reminder", reminderError);
      await haptics.error();
      Alert.alert("Reminder Failed", "Could not schedule a reminder for this list.");
    } finally {
      setSchedulingReminder(false);
    }
  }, [holiday, schedulingReminder, track]);

  const removeCollaborator = useCallback(
    (collaborator: HolidayCollaborator) => {
      if (!holiday?.is_owner || collaborator.role === "owner") {
        return;
      }

      Alert.alert(
        "Remove Collaborator",
        `Remove ${collaborator.email} from this gift list?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Remove",
            style: "destructive",
            onPress: async () => {
              try {
                await holidays.removeCollaborator(holiday.id, collaborator.user_id);
                setCollaborators((current) =>
                  current.filter((item) => item.user_id !== collaborator.user_id)
                );
                await haptics.success();
              } catch (removeError) {
                console.error("Failed to remove collaborator", removeError);
                setShareError("Could not remove collaborator.");
                await haptics.error();
              }
            },
          },
        ]
      );
    },
    [holiday, holidays]
  );

  const toggleStatusFilter = useCallback(async (statusId: number) => {
    await haptics.selection();
    setSelectedStatusIds((current) =>
      current.includes(statusId)
        ? current.filter((idValue) => idValue !== statusId)
        : [...current, statusId]
    );
  }, []);

  const clearFilters = useCallback(async () => {
    await haptics.selection();
    changePersonFilter(null);
    setSelectedStatusIds([]);
    setSearch("");
  }, [changePersonFilter]);

  return {
    clearFilters,
    closeSettings,
    collaborators,
    error,
    filteredGifts,
    getNextStatusForGift,
    giftCount: resource.data.gifts.length,
    giftSummary,
    handleAdvanceGiftStatus: advanceGiftStatus,
    handleDeleteGift: deleteGift,
    handleGiftPress: openGift,
    handleGiftLinkOpen: trackGiftLinkOpen,
    handleNativeShare,
    handleRefresh: resource.refresh,
    hasActiveFilters,
    holiday,
    holidayId,
    loading: isValidHolidayId && resource.loading,
    changeGiftEmails: (setting: GiftNotificationSetting) => {
      void changeGiftEmails(setting);
    },
    openGiftEmails,
    openSettings,
    openSharing,
    openStats,
    personChips,
    personFilter: activePersonFilter,
    refreshShareData: () => {
      void loadShareData();
    },
    refreshing: resource.refreshing,
    regenerating,
    removeCollaborator,
    savingGiftEmails,
    retryLoad: resource.reload,
    search,
    selectedPersonSummary,
    selectedStatusIds,
    schedulingReminder,
    selectPerson,
    setSearch,
    setShowFilters,
    settingsPage,
    shareError,
    shareLoading,
    shareUrl,
    showFilters,
    statuses: resource.data.statuses,
    toggleFilters: () => setShowFilters((current) => !current),
    toggleStatusFilter,
    triggerAddGift: openAddGift,
    triggerRegenerateLink: handleRegenerateLink,
    triggerScheduleReminder: handleScheduleReminder,
  };
}

export function useNewListController() {
  const router = useRouter();
  const captureScreen = useScreenActivity();
  const { holidays } = useServices();
  const track = useAnalytics();
  const [form, setForm] = useState<HolidayFormValues>(EMPTY_HOLIDAY_FORM_VALUES);
  const [selectedTemplateKey, setSelectedTemplateKey] =
    useState<HolidayListTemplateKey | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateField = useCallback((field: keyof HolidayFormValues, value: string) => {
    setSelectedTemplateKey(null);
    setForm((current) => ({ ...current, [field]: value }));
  }, []);

  const applyTemplate = useCallback(async (key: HolidayListTemplateKey) => {
    setSelectedTemplateKey(key);
    setForm(buildHolidayTemplateFormValues(key));
    setError(null);
    await haptics.selection();
  }, []);

  const handleSubmit = useCallback(async () => {
    const isCurrentScreen = captureScreen();
    if (!form.name.trim()) {
      setError("Name is required");
      return;
    }

    if (form.date.trim() && !isValidIsoDate(form.date)) {
      setError("Date must use YYYY-MM-DD");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const list = await holidays.create(buildCreateHolidayPayload(form));
      track("mobile_list_created", {
        has_date: Boolean(form.date.trim()),
        list_id: list.id,
        source: selectedTemplateKey ? "template" : "manual",
        template_key: selectedTemplateKey,
      });
      await haptics.success();
      if (isCurrentScreen()) router.back();
    } catch (submitError) {
      console.error("Failed to create list", submitError);
      setError("Failed to create list");
      await haptics.error();
    } finally {
      setLoading(false);
    }
  }, [captureScreen, form, holidays, router, selectedTemplateKey, track]);

  return {
    applyTemplate,
    error,
    form,
    handleCancel: () => router.back(),
    handleSubmit,
    loading,
    selectedTemplateKey,
    templates: HOLIDAY_LIST_TEMPLATES,
    updateField,
  };
}

export function useNewGiftController() {
  const router = useRouter();
  const captureScreen = useScreenActivity();
  const { holiday_id } = useLocalSearchParams<{ holiday_id: string }>();
  const { gifts, giftStatuses, holidays } = useServices();
  const track = useAnalytics();
  const holidayIdParam = holiday_id ? Number.parseInt(holiday_id, 10) : Number.NaN;
  const hasPresetHoliday = Number.isFinite(holidayIdParam);

  const [form, setForm] = useState<GiftFormValues>(EMPTY_GIFT_FORM_VALUES);
  const [selectedHolidayId, setSelectedHolidayId] = useState<number | null>(
    hasPresetHoliday ? holidayIdParam : null
  );
  const [preferredHolidayId, setPreferredHolidayId] = useState<number | null>(null);
  const [preferredHolidayLoaded, setPreferredHolidayLoaded] = useState(hasPresetHoliday);
  const [step, setStep] = useState<"name" | "details">("name");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const submittingRef = useRef(false);
  const [savingMode, setSavingMode] = useState<NewGiftSaveMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const openedAtRef = useRef(Date.now());
  const saving = savingMode !== null;

  const listResource = useFocusResource({
    enabled: !hasPresetHoliday,
    errorMessage: "Failed to load lists",
    initialValue: [] as Holiday[],
    load: () => holidays.getAll(),
  });

  const statusResource = useFocusResource({
    errorMessage: "Failed to load statuses",
    initialValue: [] as GiftStatus[],
    load: () => giftStatuses.getAll(),
  });

  const captureLists = useMemo(
    () => sortGiftCaptureLists(listResource.data),
    [listResource.data]
  );
  const selectedStatusId = useMemo(
    () => getResolvedGiftStatusId(form, statusResource.data),
    [form, statusResource.data]
  );
  const selectedHoliday = useMemo(
    () => captureLists.find((list) => list.id === selectedHolidayId) ?? null,
    [captureLists, selectedHolidayId]
  );

  useEffect(() => {
    if (hasPresetHoliday) {
      return;
    }

    let isMounted = true;

    AsyncStorage.getItem(LAST_CAPTURE_LIST_STORAGE_KEY)
      .then((storedHolidayId) => {
        if (!isMounted) {
          return;
        }

        const parsedHolidayId = Number.parseInt(storedHolidayId || "", 10);
        setPreferredHolidayId(Number.isFinite(parsedHolidayId) ? parsedHolidayId : null);
      })
      .finally(() => {
        if (isMounted) {
          setPreferredHolidayLoaded(true);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [hasPresetHoliday]);

  useEffect(() => {
    if (hasPresetHoliday || !preferredHolidayLoaded) {
      return;
    }

    const preferredList = getPreferredGiftCaptureList(captureLists, preferredHolidayId);
    if (!preferredList) {
      setSelectedHolidayId(null);
      return;
    }

    if (!selectedHolidayId || !captureLists.some((list) => list.id === selectedHolidayId)) {
      setSelectedHolidayId(preferredList.id);
    }
  }, [captureLists, hasPresetHoliday, preferredHolidayId, preferredHolidayLoaded, selectedHolidayId]);

  const updateField = useCallback((field: keyof GiftFormValues, value: string | number[]) => {
    setForm((current) => ({ ...current, [field]: value }));
  }, []);

  const handleHolidayChange = useCallback(async (holidayId: number) => {
    setSelectedHolidayId(holidayId);
    setPreferredHolidayId(holidayId);
    AsyncStorage.setItem(LAST_CAPTURE_LIST_STORAGE_KEY, String(holidayId)).catch(() => {
      // Best-effort preference only.
    });
    await haptics.selection();
  }, []);

  const handleStatusChange = useCallback(async (statusId: number) => {
    setForm((current) => ({ ...current, giftStatusId: statusId }));
    await haptics.selection();
  }, []);

  const pasteLinkFromClipboard = useCallback(async () => {
    const link = await readClipboardText();

    if (!link) {
      setError("Clipboard is empty");
      await haptics.warning();
      return;
    }

    updateField("link", link);
    setError(null);
    track("mobile_gift_link_pasted", {
      merchant: getMerchantLabel(link),
      source: hasPresetHoliday ? "list_detail" : "quick_capture",
    });
    await haptics.selection();
  }, [hasPresetHoliday, track, updateField]);

  const submitGift = useCallback(async (mode: NewGiftSaveMode) => {
    if (submittingRef.current) return;
    const isCurrentScreen = captureScreen();
    if (!form.name.trim()) {
      setError("Name is required");
      return;
    }

    if (!selectedHolidayId) {
      setError("No list selected");
      return;
    }

    if (!selectedStatusId) {
      setError("Please select a status");
      return;
    }

    const parsedCost = parseOptionalDecimal(form.cost);
    if (parsedCost !== undefined && (!Number.isFinite(parsedCost) || parsedCost < 0)) {
      setAdvancedOpen(true);
      setError("Cost must be a valid number of zero or more");
      return;
    }

    submittingRef.current = true;
    setError(null);
    setSavingMode(mode);

    try {
      const gift = await gifts.create(
        buildCreateGiftPayload(selectedHolidayId, form, selectedStatusId)
      );
      track("mobile_gift_idea_captured", {
        gift_id: gift.id,
        has_cost: Boolean(form.cost.trim()),
        has_giver: form.giverIds.length > 0,
        has_link: Boolean(form.link.trim()),
        has_recipient: form.recipientIds.length > 0,
        list_id: selectedHolidayId,
        save_mode: mode,
        source: hasPresetHoliday ? "list_detail" : "quick_capture",
        status_id: selectedStatusId,
        time_to_save_ms: Date.now() - openedAtRef.current,
      });
      await haptics.success();
      if (!isCurrentScreen()) return;
      if (mode === "another") {
        setForm(buildRepeatGiftCaptureValues(form));
        setStep("name");
        setAdvancedOpen(false);
        openedAtRef.current = Date.now();
      } else {
        if (isCurrentScreen()) router.back();
      }
    } catch (submitError) {
      console.error("Failed to create gift", submitError);
      setError("Failed to create gift");
      await haptics.error();
    } finally {
      submittingRef.current = false;
      setSavingMode(null);
    }
  }, [captureScreen, form, gifts, hasPresetHoliday, router, selectedHolidayId, selectedStatusId, track]);

  return {
    step,
    advancedOpen,
    setAdvancedOpen,
    canContinue: Boolean(form.name.trim()),
    handleNext: () => {
      if (form.name.trim()) {
        setError(null);
        setStep("details");
      }
    },
    handleBack: () => { if (!submittingRef.current) setStep("name"); },
    canChooseList: !hasPresetHoliday,
    canSubmit: Boolean(form.name.trim()) && Boolean(selectedHolidayId) && Boolean(selectedStatusId) && !saving,
    captureLists,
    error,
    form,
    handleCancel: () => router.back(),
    handleHolidayChange,
    handleStatusChange,
    handleSubmit: () => submitGift("done"),
    handleSubmitAndAddAnother: () => submitGift("another"),
    listsError: listResource.error,
    listsLoading: listResource.loading,
    loadingStatuses: statusResource.loading,
    openNewList: () => router.push("/(tabs)/lists/new"),
    pasteLinkFromClipboard,
    retryLists: listResource.reload,
    saving,
    savingMode,
    selectedHoliday,
    selectedHolidayId,
    selectedStatusId,
    setGiverIds: (giverIds: number[]) => updateField("giverIds", giverIds),
    setRecipientIds: (recipientIds: number[]) => updateField("recipientIds", recipientIds),
    statuses: statusResource.data,
    statusesError: statusResource.error,
    retryStatuses: statusResource.reload,
    updateField,
  };
}

export function useGiftDetailController() {
  const { giftId } = useLocalSearchParams<{ giftId: string }>();
  const router = useRouter();
  const captureScreen = useScreenActivity();
  const { gifts, giftStatuses } = useServices();
  const track = useAnalytics();
  const id = Number.parseInt(giftId ?? "", 10);
  const isValidGiftId = Number.isFinite(id);

  const [form, setForm] = useState<GiftFormValues>(EMPTY_GIFT_FORM_VALUES);
  const [saving, setSaving] = useState(false);
  const [markingPurchased, setMarkingPurchased] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const resource = useFocusResource<{
    gift: Gift | null;
    statuses: GiftStatus[];
  }>({
    enabled: isValidGiftId,
    errorMessage: "Failed to load gift",
    initialValue: {
      gift: null as Gift | null,
      statuses: [] as GiftStatus[],
    },
    key: id,
    load: async () => {
      const [gift, statuses] = await Promise.all([gifts.getById(id), giftStatuses.getAll()]);
      return { gift, statuses };
    },
  });

  const loadedGift = resource.data.gift;
  const previousGiftRef = useRef<Gift | null>(null);
  useEffect(() => {
    const previousGift = previousGiftRef.current;
    previousGiftRef.current = loadedGift;
    setForm((current) => {
      if (!loadedGift) return EMPTY_GIFT_FORM_VALUES;
      if (previousGift?.id === loadedGift.id && giftFormHasChanges(previousGift, current)) return current;
      return buildGiftFormValues(loadedGift);
    });
  }, [loadedGift]);

  const selectedStatusId = useMemo(
    () => getResolvedGiftStatusId(form, resource.data.statuses),
    [form, resource.data.statuses]
  );

  const hasChanges = useMemo(
    () => giftFormHasChanges(resource.data.gift, form),
    [resource.data.gift, form]
  );

  const purchasedStatus = useMemo(
    () => getPurchasedGiftStatus(resource.data.statuses),
    [resource.data.statuses]
  );

  const canMarkPurchased =
    Boolean(resource.data.gift) &&
    Boolean(purchasedStatus) &&
    selectedStatusId !== purchasedStatus?.id &&
    !hasChanges;

  const error = !isValidGiftId ? "Invalid gift ID" : actionError || resource.error;

  const updateField = useCallback((field: keyof GiftFormValues, value: string | number[]) => {
    setForm((current) => ({ ...current, [field]: value }));
  }, []);

  const handleStatusChange = useCallback(async (statusId: number) => {
    setForm((current) => ({ ...current, giftStatusId: statusId }));
    await haptics.selection();
  }, []);

  const handleOpenLink = useCallback(() => {
    const gift = resource.data.gift;
    if (!gift?.link) {
      return;
    }

    track("mobile_gift_link_opened", {
      gift_id: gift.id,
      list_id: gift.holiday_id,
      merchant: getMerchantLabel(gift.link),
      source: "gift_detail",
    });
  }, [resource.data.gift, track]);

  const pasteLinkFromClipboard = useCallback(async () => {
    const link = await readClipboardText();

    if (!link) {
      setActionError("Clipboard is empty");
      await haptics.warning();
      return;
    }

    updateField("link", link);
    setActionError(null);
    track("mobile_gift_link_pasted", {
      gift_id: resource.data.gift?.id,
      list_id: resource.data.gift?.holiday_id,
      merchant: getMerchantLabel(link),
      source: "gift_detail",
    });
    await haptics.selection();
  }, [resource.data.gift, track, updateField]);

  const handleMarkPurchased = useCallback(async () => {
    const gift = resource.data.gift;
    if (!gift || !purchasedStatus || hasChanges || markingPurchased) {
      return;
    }

    setActionError(null);
    setMarkingPurchased(true);

    try {
      const updatedGift = await gifts.update(id, { gift_status_id: purchasedStatus.id });
      resource.setData((current) => ({ ...current, gift: updatedGift }));
      setForm(buildGiftFormValues(updatedGift));
      track("mobile_gift_status_changed", {
        from_status_id: gift.gift_status_id,
        gift_id: updatedGift.id,
        list_id: updatedGift.holiday_id,
        source: "gift_detail_purchase_action",
        to_status_id: purchasedStatus.id,
      });
      await haptics.success();
    } catch (purchaseStatusError) {
      console.error("Failed to mark gift purchased", purchaseStatusError);
      setActionError("Failed to mark gift as purchased");
      await haptics.error();
    } finally {
      setMarkingPurchased(false);
    }
  }, [gifts, hasChanges, id, markingPurchased, purchasedStatus, resource, track]);

  const handleSave = useCallback(async () => {
    const isCurrentScreen = captureScreen();
    if (!resource.data.gift) {
      return;
    }

    if (!form.name.trim()) {
      setActionError("Name is required");
      return;
    }

    if (!selectedStatusId) {
      setActionError("Please select a status");
      return;
    }

    const parsedCost = parseOptionalDecimal(form.cost);
    if (Number.isNaN(parsedCost)) {
      setActionError("Cost must be a valid number");
      return;
    }

    setActionError(null);
    setSaving(true);

    try {
      const previousStatusId = resource.data.gift.gift_status_id;
      const gift = await gifts.update(id, buildUpdateGiftPayload(form, selectedStatusId));
      if (previousStatusId !== selectedStatusId) {
        track("mobile_gift_status_changed", {
          from_status_id: previousStatusId,
          gift_id: gift.id,
          list_id: gift.holiday_id,
          to_status_id: selectedStatusId,
        });
      }
      await haptics.success();
      if (isCurrentScreen()) router.back();
    } catch (saveError) {
      console.error("Failed to save gift", saveError);
      setActionError("Failed to save changes");
      await haptics.error();
    } finally {
      setSaving(false);
    }
  }, [captureScreen, form, gifts, id, resource.data.gift, router, selectedStatusId, track]);

  const promptDelete = useCallback(() => {
    const isCurrentScreen = captureScreen();
    Alert.alert(
      "Delete Gift",
      `Are you sure you want to delete "${resource.data.gift?.name}"? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (!isCurrentScreen()) return;
            setDeleting(true);

            try {
              await gifts.delete(id);
              await haptics.success();
              if (isCurrentScreen()) router.back();
            } catch (deleteError) {
              console.error("Failed to delete gift", deleteError);
              setActionError("Failed to delete gift");
              await haptics.error();
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  }, [captureScreen, gifts, id, resource.data.gift?.name, router]);

  return {
    deleting,
    error,
    form,
    gift: resource.data.gift,
    canMarkPurchased,
    handleCancel: () => router.back(),
    handleDelete: promptDelete,
    handleMarkPurchased,
    handleOpenLink,
    handleSave,
    handleStatusChange,
    hasChanges,
    loading: isValidGiftId && resource.loading,
    markingPurchased,
    openLink: form.link.trim(),
    pasteLinkFromClipboard,
    purchasedStatusName: purchasedStatus?.name ?? null,
    saving,
    selectedStatusId,
    setGiverIds: (giverIds: number[]) => updateField("giverIds", giverIds),
    setRecipientIds: (recipientIds: number[]) => updateField("recipientIds", recipientIds),
    statuses: resource.data.statuses,
    retryLoad: resource.reload,
    updateField,
  };
}
