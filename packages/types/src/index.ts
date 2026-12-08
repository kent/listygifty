// =============================================================================
// Base Types
// =============================================================================

export interface Timestamps {
  created_at: string;
  updated_at: string;
}

export interface BaseEntity extends Timestamps {
  id: number;
}

// =============================================================================
// User & Authentication
// =============================================================================

export type SubscriptionPlan = "free" | "premium";
export type SubscriptionStatus = "free" | "active" | "expired";

export interface User extends BaseEntity {
  email: string;
  clerk_user_id: string;
  first_name: string | null;
  last_name: string | null;
  subscription_plan: SubscriptionPlan;
  subscription_expires_at: string | null;
  gift_count: number;
  gifts_remaining: number | null; // null = unlimited (premium)
  can_create_gift: boolean;
  subscription_status: SubscriptionStatus;
}

export interface AuthResponse {
  message: string;
  user: User;
}

export interface SignOutResponse {
  message: string;
}

// =============================================================================
// Person
// =============================================================================

export const RELATIONSHIP_CATEGORIES = [
  "family",
  "friends",
  "co-workers",
  "vendors",
  "partners",
  "investors",
] as const;

export type RelationshipCategory = (typeof RELATIONSHIP_CATEGORIES)[number];

export interface Person extends BaseEntity {
  name: string;
  email: string | null;
  relationship: string | null;
  age: number | null;
  gender: string | null;
  birthday: string | null;
  milestone_label: string | null;
  milestone_date: string | null;
  notes: string | null;
  default_shipping_address_id: number | null;
  default_shipping_address: Address | null;
  gift_count: number;
  user_id: number;
  is_mine: boolean;
  is_shared: boolean;
}

export interface PersonWithGifts extends Person {
  gifts_received: Gift[];
  gifts_given: Gift[];
}

export interface CreatePersonRequest {
  person: {
    name: string;
    email?: string;
    relationship?: string;
    age?: number;
    gender?: string;
    birthday?: string | null;
    milestone_label?: string | null;
    milestone_date?: string | null;
    notes?: string;
    default_shipping_address_id?: number | null;
  };
}

export interface UpdatePersonRequest {
  person: Partial<CreatePersonRequest["person"]>;
}

// =============================================================================
// Gift Status
// =============================================================================

export interface GiftStatus extends BaseEntity {
  name: string;
  position: number;
  color?: string | null;
}

export interface CreateGiftStatusRequest {
  gift_status: {
    name: string;
    position: number;
  };
}

export interface UpdateGiftStatusRequest {
  gift_status: Partial<CreateGiftStatusRequest["gift_status"]>;
}

// =============================================================================
// Holiday
// =============================================================================

export type HolidayRole = "owner" | "collaborator";

/** How you hear about new gifts on a shared list. */
export type GiftNotificationSetting = "daily" | "off";

export interface Holiday extends BaseEntity {
  name: string;
  date: string | null; // ISO date string (YYYY-MM-DD), null for templates
  icon: string | null; // Lucide icon name
  is_template: boolean;
  completed: boolean;
  archived: boolean;
  share_token: string | null; // Only visible to owner
  is_owner: boolean;
  role: HolidayRole | null;
  collaborator_count: number;
  /** Your own setting for this list; null for templates. */
  gift_notifications?: GiftNotificationSetting | null;
  /** Whether you get this list's status by email each morning; null for templates. */
  daily_status_email?: boolean | null;
}

export interface HolidayCollaborator {
  user_id: number;
  email: string;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  role: HolidayRole;
}

export interface HolidayWithGifts extends Holiday {
  gifts: Gift[];
}

export interface HolidayWithCollaborators extends Holiday {
  collaborators: HolidayCollaborator[];
}

export interface CreateHolidayRequest {
  holiday: {
    name: string;
    date?: string | null;
    icon?: string;
    completed?: boolean;
    archived?: boolean;
  };
}

export interface UpdateHolidayRequest {
  holiday: Partial<CreateHolidayRequest["holiday"]>;
}

export interface ShareLinkResponse {
  share_token: string;
  share_url: string;
}

export interface JoinHolidayRequest {
  share_token: string;
}

export interface JoinHolidayResponse extends Holiday {}


// =============================================================================
// Gift
// =============================================================================

export interface GiftCreator {
  id: number;
  email: string;
  first_name: string | null;
  last_name: string | null;
  safe_name: string;
}

export interface Gift extends BaseEntity {
  name: string;
  description: string | null;
  link: string | null;
  cost: string | null; // Decimal comes as string from Rails
  holiday_id: number;
  gift_status_id: number;
  position: number;
  gift_status: GiftStatus;
  holiday: Holiday;
  recipients: Person[];
  givers: Person[];
  gift_recipients: GiftRecipientWithAddress[];
  created_by: GiftCreator | null;
  is_mine: boolean;
  /** Link to the gift's photo. Older APIs leave it out. */
  photo_url?: string | null;
  /** Where the giver stored or hid the gift. Private to the gift's list members. Older APIs leave it out. */
  location?: string | null;
}

export interface GiftSummary extends BaseEntity {
  name: string;
  description: string | null;
  link: string | null;
  cost: string | null;
  holiday_id: number;
  gift_status_id: number;
  gift_status: GiftStatus;
}

export interface CreateGiftRequest {
  gift: {
    name: string;
    description?: string;
    link?: string;
    /** Blank or null clears it. */
    location?: string | null;
    cost?: number;
    holiday_id: number;
    gift_status_id: number;
    position?: number;
    recipient_ids?: number[];
    giver_ids?: number[];
  };
}

export interface UpdateGiftRequest {
  gift: Partial<CreateGiftRequest["gift"]>;
}

// =============================================================================
// Join Tables (for reference, typically not returned directly)
// =============================================================================

export interface GiftGiver extends BaseEntity {
  gift_id: number;
  person_id: number;
}

export interface GiftRecipient extends BaseEntity {
  gift_id: number;
  person_id: number;
  shipping_address_id: number | null;
}

export interface GiftRecipientWithAddress extends BaseEntity {
  person_id: number;
  shipping_address_id: number | null;
  person: Person;
  shipping_address: Address | null;
}

export interface UpdateGiftRecipientRequest {
  gift_recipient: {
    shipping_address_id: number | null;
  };
}

// =============================================================================
// Bootstrap
// =============================================================================

export interface AppBootstrapData {
  holiday_templates: Holiday[];
  holidays: Holiday[];
  people: Person[];
  gift_statuses: GiftStatus[];
  gift_exchanges: GiftExchange[];
  gift_total: number;
  pending_gifts: Gift[];
  pending_gift_total: number;
}

export interface AppBootstrapResponse {
  workspaces: Workspace[];
  current_workspace_id: number | null;
  billing_status: BillingStatus;
  data: AppBootstrapData;
}

export interface HolidayUser extends BaseEntity {
  holiday_id: number;
  user_id: number;
  role: HolidayRole;
}

// =============================================================================
// API Response Types
// =============================================================================

export interface ApiError {
  error?: string;
  errors?: string[];
}

export interface ValidationError {
  errors: string[];
}

// List responses (arrays)
export type UsersResponse = User[];
export type PeopleResponse = Person[];
export type HolidaysResponse = Holiday[];
export type GiftsResponse = Gift[];
export type GiftStatusesResponse = GiftStatus[];

// =============================================================================
// API Endpoints (for documentation/type-safety)
// =============================================================================

export const API_ENDPOINTS = {
  // Auth
  signUp: "/users",
  signIn: "/users/sign_in",
  signOut: "/users/sign_out",

  // People
  people: "/people",
  person: (id: number) => `/people/${id}`,

  // Holidays
  holidays: "/holidays",
  holidayTemplates: "/holidays/templates",
  holiday: (id: number) => `/holidays/${id}`,
  holidayShare: (id: number) => `/holidays/${id}/share`,
  holidayJoin: "/holidays/join",
  holidayLeave: (id: number) => `/holidays/${id}/leave`,
  holidayCollaborators: (id: number) => `/holidays/${id}/collaborators`,
  holidayRemoveCollaborator: (id: number, userId: number) =>
    `/holidays/${id}/collaborators/${userId}`,

  // Gifts
  gifts: "/gifts",
  gift: (id: number) => `/gifts/${id}`,
  giftRecipient: (giftId: number, recipientId: number) =>
    `/gifts/${giftId}/gift_recipients/${recipientId}`,

  // Gift Statuses
  giftStatuses: "/gift_statuses",
  giftStatus: (id: number) => `/gift_statuses/${id}`,

  // Billing
  billingStatus: "/billing/status",
  createCheckoutSession: "/billing/create_checkout_session",

  // Gift Suggestions
  giftSuggestions: (personId: number) => `/people/${personId}/gift_suggestions`,
  refineGiftSuggestions: (personId: number) => `/people/${personId}/gift_suggestions/refine`,
  giftSuggestion: (id: number) => `/gift_suggestions/${id}`,
  acceptGiftSuggestion: (id: number) => `/gift_suggestions/${id}/accept`,

  // Match Arrangements
  matchArrangements: "/match_arrangements",
  matchArrangement: (id: number) => `/match_arrangements/${id}`,
  matchArrangementsByHoliday: (holidayId: number) => `/holidays/${holidayId}/match_arrangements`,
} as const;

// =============================================================================
// Gift Filters
// =============================================================================

export interface GiftFilterState {
  search: string;
  statusIds: number[];
  recipientIds: number[];
  giverIds: number[];
  costRange: CostRange | null;
}

export type CostRange = "under25" | "25to50" | "50to100" | "over100" | "custom";

export interface CostRangeCustom {
  min: number | null;
  max: number | null;
}

export const COST_RANGE_LABELS: Record<CostRange, string> = {
  under25: "Under $25",
  "25to50": "$25 - $50",
  "50to100": "$50 - $100",
  over100: "Over $100",
  custom: "Custom",
};

export const DEFAULT_GIFT_FILTERS: GiftFilterState = {
  search: "",
  statusIds: [],
  recipientIds: [],
  giverIds: [],
  costRange: null,
};

// =============================================================================
// Gift List Summary Helpers
// =============================================================================

export interface GiftStatusSummary {
  statusId: number;
  name: string;
  count: number;
  totalCost: number;
}

export interface GiftListSummary {
  totalGifts: number;
  totalCost: number;
  pricedGiftCount: number;
  unpricedGiftCount: number;
  assignedGiftCount: number;
  unassignedGiftCount: number;
  completedGiftCount: number;
  remainingGiftCount: number;
  completionPercent: number;
  statusCounts: GiftStatusSummary[];
}

const BOUGHT_STATUS_TERMS = ["purchased", "bought"] as const;

const COMPLETE_STATUS_TERMS = [
  ...BOUGHT_STATUS_TERMS,
  "complete",
  "completed",
  "delivered",
  "done",
  "received",
  "shipped",
  "wrapped",
] as const;

function parseGiftCost(cost: string | null | undefined): number | null {
  if (!cost) {
    return null;
  }

  const parsed = Number.parseFloat(cost.replace(/[$,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function sortStatusesByPosition(statuses: GiftStatus[]): GiftStatus[] {
  return [...statuses].sort((left, right) => {
    const positionDifference = left.position - right.position;
    if (positionDifference !== 0) {
      return positionDifference;
    }

    return left.name.localeCompare(right.name);
  });
}

function getCompletionStatusIds(statuses: GiftStatus[]): Set<number> {
  if (statuses.length < 2) {
    return new Set();
  }

  // Buying the gift is the work a person tracks, so everything from that step on counts.
  const sortedStatuses = sortStatusesByPosition(statuses);
  const bought = sortedStatuses.find((status) =>
    BOUGHT_STATUS_TERMS.some((term) => status.name.toLowerCase().includes(term))
  );
  const firstCompletePosition = bought?.position ?? sortedStatuses[sortedStatuses.length - 1]?.position;
  return new Set(
    sortedStatuses
      .filter((status) => status.position >= firstCompletePosition)
      .map((status) => status.id)
  );
}

function isCompleteStatusName(statusName: string | null | undefined): boolean {
  const normalizedName = statusName?.trim().toLowerCase() ?? "";
  return COMPLETE_STATUS_TERMS.some((term) => normalizedName.includes(term));
}

export function isGiftComplete(gift: Gift, statuses: GiftStatus[] = []): boolean {
  const completeStatusIds = getCompletionStatusIds(statuses);

  if (completeStatusIds.size > 0) {
    return completeStatusIds.has(gift.gift_status_id);
  }

  return isCompleteStatusName(gift.gift_status?.name);
}

export function summarizeGifts(gifts: Gift[], statuses: GiftStatus[] = []): GiftListSummary {
  const statusCountsById = new Map<number, GiftStatusSummary>();

  sortStatusesByPosition(statuses).forEach((status) => {
    statusCountsById.set(status.id, {
      statusId: status.id,
      name: status.name,
      count: 0,
      totalCost: 0,
    });
  });

  let totalCost = 0;
  let pricedGiftCount = 0;
  let assignedGiftCount = 0;
  let completedGiftCount = 0;

  gifts.forEach((gift) => {
    const cost = parseGiftCost(gift.cost);
    if (cost !== null) {
      totalCost += cost;
      pricedGiftCount += 1;
    }

    if (gift.recipients.length > 0) {
      assignedGiftCount += 1;
    }

    if (isGiftComplete(gift, statuses)) {
      completedGiftCount += 1;
    }

    const statusSummary =
      statusCountsById.get(gift.gift_status_id) ??
      {
        statusId: gift.gift_status_id,
        name: gift.gift_status?.name ?? "Unknown",
        count: 0,
        totalCost: 0,
      };

    statusSummary.count += 1;
    statusSummary.totalCost += cost ?? 0;
    statusCountsById.set(statusSummary.statusId, statusSummary);
  });

  const totalGifts = gifts.length;
  const completionPercent =
    totalGifts === 0 ? 0 : Math.round((completedGiftCount / totalGifts) * 100);

  return {
    totalGifts,
    totalCost,
    pricedGiftCount,
    unpricedGiftCount: totalGifts - pricedGiftCount,
    assignedGiftCount,
    unassignedGiftCount: totalGifts - assignedGiftCount,
    completedGiftCount,
    remainingGiftCount: totalGifts - completedGiftCount,
    completionPercent,
    statusCounts: [...statusCountsById.values()].filter(
      (summary) => summary.count > 0 || statuses.some((status) => status.id === summary.statusId)
    ),
  };
}

function normalizeGiftSearchValue(value: string): string {
  return value.trim().toLowerCase();
}

function searchableGiftValues(gift: Gift): string[] {
  return [
    gift.name,
    gift.description,
    gift.link,
    gift.location,
    gift.cost,
    gift.cost ? `$${gift.cost}` : null,
    gift.gift_status?.name,
    gift.holiday?.name,
    gift.created_by?.safe_name,
    gift.created_by?.email,
    ...gift.recipients.flatMap((recipient) => [recipient.name, recipient.email]),
    ...gift.givers.flatMap((giver) => [giver.name, giver.email]),
  ].filter((value): value is string => Boolean(value));
}

export function giftMatchesSearch(gift: Gift, search: string): boolean {
  const normalizedSearch = normalizeGiftSearchValue(search);
  if (!normalizedSearch) {
    return true;
  }

  const numericSearch = normalizedSearch.replace(/[$,\s]/g, "");
  const cost = parseGiftCost(gift.cost);

  if (
    numericSearch &&
    cost !== null &&
    cost.toFixed(2).includes(numericSearch)
  ) {
    return true;
  }

  return searchableGiftValues(gift).some((value) =>
    normalizeGiftSearchValue(value).includes(normalizedSearch)
  );
}

// =============================================================================
// Gift List Person Chips
// =============================================================================

export const UNASSIGNED_PERSON_FILTER = "none" as const;

/** `null` shows everyone, a number is a person id, "none" is gifts with no recipient. */
export type GiftPersonFilter = number | typeof UNASSIGNED_PERSON_FILTER | null;

export interface GiftPersonChip {
  key: number | typeof UNASSIGNED_PERSON_FILTER;
  name: string;
  initials: string;
  count: number;
  /** Sum of the costs that are set. A gift for several people counts for each of them. */
  totalCost: number;
  pricedGiftCount: number;
  minCost: number | null;
  maxCost: number | null;
}

export const UNASSIGNED_PERSON_LABEL = "No one yet";

export function getPersonInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return "?";
  }
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/**
 * One chip per person with gifts on the list, most gifts first and ties by name.
 * "No one yet" (gifts with no recipient) always comes last.
 */
export function buildGiftPersonChips(gifts: Gift[]): GiftPersonChip[] {
  const byPerson = new Map<number | typeof UNASSIGNED_PERSON_FILTER, GiftPersonChip>();

  const add = (
    key: GiftPersonChip["key"],
    name: string,
    initials: string,
    cost: number | null
  ) => {
    const chip = byPerson.get(key) ?? {
      key,
      name,
      initials,
      count: 0,
      totalCost: 0,
      pricedGiftCount: 0,
      minCost: null,
      maxCost: null,
    };
    chip.count += 1;
    if (cost !== null) {
      chip.totalCost += cost;
      chip.pricedGiftCount += 1;
      chip.minCost = chip.minCost === null ? cost : Math.min(chip.minCost, cost);
      chip.maxCost = chip.maxCost === null ? cost : Math.max(chip.maxCost, cost);
    }
    byPerson.set(key, chip);
  };

  for (const gift of gifts) {
    const cost = parseGiftCost(gift.cost);
    const recipients = [...new Map(gift.recipients.map((person) => [person.id, person])).values()];
    if (recipients.length === 0) {
      add(UNASSIGNED_PERSON_FILTER, UNASSIGNED_PERSON_LABEL, "?", cost);
    }
    for (const person of recipients) {
      add(person.id, person.name, getPersonInitials(person.name), cost);
    }
  }

  const unassigned = byPerson.get(UNASSIGNED_PERSON_FILTER);
  byPerson.delete(UNASSIGNED_PERSON_FILTER);

  const people = [...byPerson.values()].sort(
    (left, right) =>
      right.count - left.count ||
      left.name.localeCompare(right.name) ||
      Number(left.key) - Number(right.key)
  );

  return unassigned ? [...people, unassigned] : people;
}

/** Falls back to everyone when the chosen person no longer has gifts on the list. */
export function resolveGiftPersonFilter(
  chips: GiftPersonChip[],
  filter: GiftPersonFilter
): GiftPersonFilter {
  return filter !== null && chips.some((chip) => chip.key === filter) ? filter : null;
}

export function filterGiftsByPerson<T extends Gift>(gifts: T[], filter: GiftPersonFilter): T[] {
  if (filter === null) {
    return gifts;
  }
  if (filter === UNASSIGNED_PERSON_FILTER) {
    return gifts.filter((gift) => gift.recipients.length === 0);
  }
  return gifts.filter((gift) => gift.recipients.some((person) => person.id === filter));
}

/**
 * Orders gifts by their top-ranked recipient so the list scans person by person,
 * keeping the existing order within each person. Gifts with no recipient go last.
 */
export function sortGiftsByPerson<T extends Gift>(gifts: T[], chips: GiftPersonChip[]): T[] {
  const rank = new Map(chips.map((chip, index) => [chip.key, index]));
  const rankOf = (gift: T) =>
    gift.recipients.length === 0
      ? chips.length
      : Math.min(...gift.recipients.map((person) => rank.get(person.id) ?? chips.length));

  return gifts
    .map((gift, index) => ({ gift, index, rank: rankOf(gift) }))
    .sort((left, right) => left.rank - right.rank || left.index - right.index)
    .map((entry) => entry.gift);
}

/** "3 gifts · $60.00 total · $10.00-$30.00 each", dropping the price parts when no gift has a cost. */
export function formatGiftPersonSummary(
  chip: Pick<GiftPersonChip, "count" | "totalCost" | "pricedGiftCount" | "minCost" | "maxCost">,
  formatMoney: (value: number) => string
): string {
  const parts = [`${chip.count} ${chip.count === 1 ? "gift" : "gifts"}`];
  if (chip.pricedGiftCount > 0) {
    parts.push(`${formatMoney(chip.totalCost)} total`);
  }
  if (chip.pricedGiftCount > 1 && chip.minCost !== chip.maxCost) {
    parts.push(`${formatMoney(chip.minCost ?? 0)}-${formatMoney(chip.maxCost ?? 0)} each`);
  }
  return parts.join(" · ");
}

// =============================================================================
// People Summary Helpers
// =============================================================================

export interface PeopleSummary {
  totalPeople: number;
  withGiftsCount: number;
  withoutGiftsCount: number;
  sharedPeopleCount: number;
  upcomingDateCount: number;
  missingRelationshipCount: number;
}

function parseDateOnlyParts(dateString?: string | null): { monthIndex: number; day: number } | null {
  if (!dateString) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, monthIndex, day));

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== monthIndex ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return { monthIndex, day };
}

function getAnnualDateDistanceInDays(
  dateString: string | null,
  now: Date
): number | null {
  const parts = parseDateOnlyParts(dateString);
  if (!parts) {
    return null;
  }

  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let targetUtc = Date.UTC(now.getFullYear(), parts.monthIndex, parts.day);

  if (targetUtc < todayUtc) {
    targetUtc = Date.UTC(now.getFullYear() + 1, parts.monthIndex, parts.day);
  }

  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function personHasUpcomingDate(
  person: Pick<Person, "birthday" | "milestone_date">,
  now: Date = new Date(),
  withinDays = 30
): boolean {
  const birthdayDistance = getAnnualDateDistanceInDays(person.birthday, now);
  const milestoneDistance = getAnnualDateDistanceInDays(person.milestone_date, now);

  return [birthdayDistance, milestoneDistance].some(
    (distance): distance is number => distance !== null && distance <= withinDays
  );
}

export function summarizePeople(
  people: Person[],
  now: Date = new Date()
): PeopleSummary {
  return people.reduce(
    (summary, person) => {
      summary.totalPeople += 1;

      if (person.gift_count > 0) {
        summary.withGiftsCount += 1;
      } else {
        summary.withoutGiftsCount += 1;
      }

      if (person.is_shared) {
        summary.sharedPeopleCount += 1;
      }

      if (personHasUpcomingDate(person, now)) {
        summary.upcomingDateCount += 1;
      }

      if (!person.relationship?.trim()) {
        summary.missingRelationshipCount += 1;
      }

      return summary;
    },
    {
      totalPeople: 0,
      withGiftsCount: 0,
      withoutGiftsCount: 0,
      sharedPeopleCount: 0,
      upcomingDateCount: 0,
      missingRelationshipCount: 0,
    } satisfies PeopleSummary
  );
}

function normalizePersonSearchValue(value: string): string {
  return value.trim().toLowerCase();
}

function searchablePersonValues(person: Person): string[] {
  return [
    person.name,
    person.email,
    person.relationship,
    person.notes,
    person.birthday,
    person.milestone_label,
    person.milestone_date,
    person.gift_count > 0 ? `${person.gift_count} gifts` : "no gifts",
    person.is_shared ? "shared" : null,
  ].filter((value): value is string => Boolean(value));
}

export function personMatchesSearch(person: Person, search: string): boolean {
  const normalizedSearch = normalizePersonSearchValue(search);
  if (!normalizedSearch) {
    return true;
  }

  return searchablePersonValues(person).some((value) =>
    normalizePersonSearchValue(value).includes(normalizedSearch)
  );
}

// =============================================================================
// Billing
// =============================================================================

export type BillingPlan = "yearly" | "two_year";

export interface BillingStatus {
  subscription_plan: SubscriptionPlan;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  gift_count: number;
  gifts_remaining: number | null;
  can_create_gift: boolean;
  free_limit: number;
}

export interface CheckoutSessionRequest {
  plan: BillingPlan;
}

export interface CheckoutSessionResponse {
  checkout_url: string;
  session_id: string;
}

export interface GiftLimitError {
  error: string;
  message: string;
  gifts_remaining: number;
  upgrade_required: boolean;
}

export interface CouponRedemptionRequest {
  code: string;
}

export interface CouponRedemptionResponse {
  success: boolean;
  message: string;
  animation: "christmas" | null;
  subscription_expires_at: string;
}

export const BILLING_PLANS = {
  yearly: {
    id: "yearly" as const,
    name: "1 Year",
    price: 25,
    pricePerDay: 0.068,
    currency: "CAD",
    years: 1,
    savings: null,
  },
  two_year: {
    id: "two_year" as const,
    name: "2 Years",
    price: 40,
    pricePerDay: 0.055,
    currency: "CAD",
    years: 2,
    savings: 10,
  },
} as const;

export const FREE_GIFT_LIMIT = 10;

// =============================================================================
// Gift Suggestions (AI-powered, Premium feature)
// =============================================================================

export interface GiftSuggestion extends BaseEntity {
  name: string;
  description: string | null;
  approximate_price: string | null;
  person_id: number;
  holiday_id: number | null;
  holiday: Holiday | null;
}

export type GiftSuggestionsResponse = GiftSuggestion[];

export interface GiftSuggestionPremiumError {
  error: string;
  message: string;
  upgrade_required: boolean;
}

export interface RefineForHolidayRequest {
  suggestion_ids: number[];
  holiday_id: number;
}

// =============================================================================
// Utility Types
// =============================================================================

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ApiRequestConfig {
  method: HttpMethod;
  headers?: Record<string, string>;
  body?: unknown;
}

// =============================================================================
// Gift Match Arrangements (for comparing gifts across people)
// =============================================================================

export interface MatchSlot extends BaseEntity {
  match_arrangement_id: number;
  person_id: number;
  gift_id: number | null;
  group_key: string | null;
  row_index: number; // Which row (0-based) this slot is in
}

export interface MatchGrouping {
  id: string;
  label: string;
  person_id: number;
  gift_ids: number[];
}

/** A titled divider on the matching canvas, e.g. "From Nana". It sits above the row at row_index. */
export interface MatchSection {
  id: string;
  title: string;
  row_index: number;
}

/** The most people (columns) one arrangement can hold. The API enforces the same number. */
export const MATCH_MAX_PEOPLE = 24;
export const MATCH_MAX_SECTIONS = 20;
export const MATCH_SECTION_TITLE_MAX_LENGTH = 60;

export interface MatchArrangement extends BaseEntity {
  holiday_id: number;
  title: string;
  /** One column per person, in column order. Up to MATCH_MAX_PEOPLE. */
  person_ids: number[];
  slots: MatchSlot[];
  groupings: MatchGrouping[];
  /** Older APIs leave it out. */
  sections?: MatchSection[];
}

export interface CreateMatchArrangementRequest {
  match_arrangement: {
    holiday_id: number;
    title?: string;
    person_ids: number[];
    groupings?: MatchGrouping[];
    sections?: MatchSection[];
  };
}

export interface UpdateMatchArrangementRequest {
  match_arrangement: {
    title?: string;
    person_ids?: number[];
    slots?: Array<{
      id?: number;
      person_id: number;
      gift_id: number | null;
      group_key?: string | null;
      row_index: number;
    }>;
    groupings?: MatchGrouping[];
    sections?: MatchSection[];
  };
}

export type MatchArrangementsResponse = MatchArrangement[];

// =============================================================================
// Notification Preferences
// =============================================================================

export interface NotificationPreferences {
  pending_gifts_reminder_enabled: boolean;
  no_gifts_before_christmas_enabled: boolean;
  no_gift_lists_december_enabled: boolean;
  morning_ideas_digest_enabled: boolean;
  last_year_recipients_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface UpdateNotificationPreferencesRequest {
  pending_gifts_reminder_enabled?: boolean;
  no_gifts_before_christmas_enabled?: boolean;
  no_gift_lists_december_enabled?: boolean;
  morning_ideas_digest_enabled?: boolean;
  last_year_recipients_enabled?: boolean;
}

export interface EmailDeliverySummary {
  kind: string;
  subject: string;
  sent_at: string;
  status: "sent" | "failed";
}

// Response for token-based email preferences
export interface EmailPreferencesResponse {
  user: {
    email: string;
    name: string;
  };
  preferences: NotificationPreferences;
}

// =============================================================================
// Gift Exchanges
// =============================================================================

export type ExchangeStatus = "draft" | "inviting" | "active" | "completed";
export type ParticipantStatus = "invited" | "accepted" | "declined";

export interface GiftExchange extends BaseEntity {
  name: string;
  slug: string;
  exchange_date: string | null;
  status: ExchangeStatus;
  budget_min: string | null;
  budget_max: string | null;
  // Everyone who joined can see each other's wishlist. Older APIs leave it out.
  shared_wishlists?: boolean;
  user_id: number;
  is_owner: boolean;
  participant_count: number;
  accepted_count: number;
  published_at: string | null;
  can_publish: boolean;
  can_start: boolean;
  role: "organizer" | "participant" | "giver" | null;
  roles: Array<"owner" | "organizer" | "participant" | "matcher">;
  capabilities: {
    organize: boolean;
    participate: boolean;
    view_match: boolean;
    nudge_match: boolean;
    publish: boolean;
    redo: boolean;
    delete: boolean;
  };
  my_participant?: ExchangeParticipant | null;
  share_url?: string | null;
}

export interface ExchangeJoinDetails {
  exchange: {
    name: string;
    slug: string;
    exchange_date: string | null;
    budget_min: string | null;
    budget_max: string | null;
    owner_name: string;
    accepted_count: number;
  };
  join_open: boolean;
  closed_reason: string | null;
}

export interface ExchangeJoinResponse {
  message: string;
  exchange: GiftExchange;
}

export interface GiftExchangeWithParticipants extends GiftExchange {
  exchange_participants: ExchangeParticipant[];
}

export interface ExchangeParticipant extends BaseEntity {
  gift_exchange_id: number;
  user_id: number | null;
  name: string;
  email?: string;
  status: ParticipantStatus;
  display_name: string;
  has_user: boolean;
  wishlist_count: number;
  invite_token?: string; // Only visible to admin
  phone?: string | null; // Only visible to the organizer, in E.164 form
  last_nudged_at?: string | null; // Only visible to the organizer
  // When the organizer confirmed this person said it's OK to text them. Only
  // visible to the organizer.
  text_consent_at?: string | null;
  can_nudge?: boolean; // Only visible to the organizer
  matched_participant_id?: number | null;
  matched_participant?: ExchangeParticipantWithWishlist | null;
  // Your own place only: the wishlist of yours this exchange shows.
  wishlist?: ExchangeWishlistRef | null;
  // Someone else, opened on their own: what you can see of their wishlist.
  wishlist_access?: WishlistAccess;
  // Only when wishlist_access lets you read it.
  wishlist_items?: WishlistItem[];
}

// What you can see of another person's wishlist in an exchange. "match" is
// the person you drew. "shared" means the organizer opened everyone's list.
// Otherwise a list opens once its owner approves a request.
export type WishlistAccess =
  | "own"
  | "match"
  | "shared"
  | "approved"
  | "pending"
  | "denied"
  | "none"
  | "unavailable";

export const VISIBLE_WISHLIST_ACCESS: readonly WishlistAccess[] = ["own", "match", "shared", "approved"];

export type WishlistAccessRequestStatus = "pending" | "approved" | "denied";

// Anonymous to the person asked, so it never says who asked.
export interface WishlistAccessRequest extends BaseEntity {
  gift_exchange_id: number;
  status: WishlistAccessRequestStatus;
  decided_at: string | null;
  requested_participant_id: number;
  requested_name: string;
}

export interface ExchangeWishlistRef {
  id: number;
  name: string;
  item_count: number;
}

export interface ExchangeParticipantWithWishlist extends ExchangeParticipant {
  wishlist_items: WishlistItem[];
}

export interface WishlistItem extends BaseEntity {
  exchange_participant_id: number;
  name: string;
  description: string | null;
  link: string | null;
  price: string | null;
  photo_url: string | null;
  has_photo: boolean;
  // Newer APIs only. Older ones leave these out.
  position?: number;
  price_display?: string | null;
  wishlist_id?: number;
  /**
   * What's taken, for someone looking at another person's list in an
   * exchange. The list's owner always gets true, 0 and null, so they can't
   * tell what was bought. Older APIs leave these out, and then nothing can be
   * marked.
   */
  is_available?: boolean;
  claimed_quantity?: number;
  my_claim?: { status: ClaimStatus } | null;
}

export interface ExchangeExclusion extends BaseEntity {
  gift_exchange_id: number;
  participant_a_id: number;
  participant_b_id: number;
  participant_a: {
    id: number;
    name: string;
  };
  participant_b: {
    id: number;
    name: string;
  };
}

export type ExchangeNotificationKind =
  | "wishlist_item_added"
  | "wishlist_changed"
  | "wishlist_nudge"
  | "wishlist_access_requested"
  | "wishlist_access_approved"
  | "wishlist_access_denied";

export interface ExchangeNotification extends BaseEntity {
  gift_exchange_id: number;
  kind: ExchangeNotificationKind;
  message: string;
  wishlist_item_id: number | null;
  read_at: string | null;
  // Newer APIs only, on the wishlist_access_* kinds.
  wishlist_access_request?: WishlistAccessRequest | null;
}

// A request the person asked still has to answer.
export function isPendingWishlistRequest(notification: ExchangeNotification): boolean {
  return (
    notification.kind === "wishlist_access_requested" &&
    notification.wishlist_access_request?.status === "pending"
  );
}

// Request types
export interface CreateGiftExchangeRequest {
  gift_exchange: {
    name: string;
    exchange_date?: string;
    budget_min?: number;
    budget_max?: number;
    shared_wishlists?: boolean;
    include_creator?: boolean;
  };
}

export interface UpdateGiftExchangeRequest {
  gift_exchange: Partial<CreateGiftExchangeRequest["gift_exchange"]>;
}

export interface CreateExchangeParticipantRequest {
  exchange_participant: {
    name: string;
    email: string;
  };
}

export interface UpdateExchangeParticipantRequest {
  exchange_participant: Partial<CreateExchangeParticipantRequest["exchange_participant"]> & { phone?: string };
}

// A nudge can fix the email or add a phone number before it sends.
export interface NudgeExchangeParticipantRequest {
  exchange_participant?: {
    email?: string;
    phone?: string;
    // True when the person said it's OK to text them. Without it, no text.
    text_consent?: boolean;
  };
}

export interface NudgeExchangeParticipantResponse {
  participant: ExchangeParticipant;
  emailed: boolean;
  text: "sent" | "failed" | "skipped";
  text_error: string | null;
}

export interface CreateWishlistItemRequest {
  wishlist_item: {
    name: string;
    description?: string;
    link?: string;
    price?: number;
  };
}

export interface UpdateWishlistItemRequest {
  wishlist_item: Partial<CreateWishlistItemRequest["wishlist_item"]>;
}

export interface CreateExchangeExclusionRequest {
  exchange_exclusion: {
    participant_a_id: number;
    participant_b_id: number;
  };
}

// Response types
export type GiftExchangesResponse = GiftExchange[];
export type ExchangeParticipantsResponse = ExchangeParticipant[];
export type WishlistItemsResponse = WishlistItem[];
export type ExchangeExclusionsResponse = ExchangeExclusion[];

// Invite response (public endpoint)
export interface ExchangeInviteDetails {
  exchange: {
    id: number;
    name: string;
    slug: string;
    exchange_date: string | null;
    budget_min: string | null;
    budget_max: string | null;
    owner_name: string;
  };
  participant: {
    name: string;
    email: string;
    status: ParticipantStatus;
  };
  join_open: boolean;
  closed_reason: string | null;
}

export interface AcceptInviteResponse {
  message: string;
  exchange: GiftExchange;
  participant: ExchangeParticipant;
}

// API Endpoints for gift exchanges
// The number nudge texts come from, as people see it on their phone. Matches
// TWILIO_FROM_NUMBER on the API.
export const NUDGE_TEXT_FROM_NUMBER = "(289) 379-7875";

export const EXCHANGE_API_ENDPOINTS = {
  // Gift Exchanges
  giftExchanges: "/gift_exchanges",
  giftExchange: (slug: string) => `/gift_exchanges/${slug}`,
  startExchange: (id: number) => `/gift_exchanges/${id}/start`,
  
  // Participants
  exchangeParticipants: (exchangeId: number) => `/gift_exchanges/${exchangeId}/exchange_participants`,
  exchangeParticipant: (exchangeId: number, participantId: number) => 
    `/gift_exchanges/${exchangeId}/exchange_participants/${participantId}`,
  resendInvite: (exchangeId: number, participantId: number) => 
    `/gift_exchanges/${exchangeId}/exchange_participants/${participantId}/resend_invite`,
  nudgeParticipant: (exchangeId: number, participantId: number) =>
    `/gift_exchanges/${exchangeId}/exchange_participants/${participantId}/nudge`,
  
  // Wishlist Items
  wishlistItems: (exchangeId: number, participantId: number) => 
    `/gift_exchanges/${exchangeId}/exchange_participants/${participantId}/exchange_wishlist_items`,
  wishlistItem: (exchangeId: number, participantId: number, itemId: number) => 
    `/gift_exchanges/${exchangeId}/exchange_participants/${participantId}/exchange_wishlist_items/${itemId}`,
  
  // Exclusions
  exchangeExclusions: (exchangeId: number) => `/gift_exchanges/${exchangeId}/exchange_exclusions`,
  exchangeExclusion: (exchangeId: number, exclusionId: number) => 
    `/gift_exchanges/${exchangeId}/exchange_exclusions/${exclusionId}`,
  
  // Invites (public)
  exchangeInvite: (token: string) => `/exchange_invite/${token}`,
  acceptInvite: (token: string) => `/exchange_invite/${token}/accept`,
  declineInvite: (token: string) => `/exchange_invite/${token}/decline`,
} as const;

// =============================================================================
// Workspaces
// =============================================================================

export type WorkspaceType = "personal" | "business";
export type WorkspaceRole = "owner" | "admin" | "member";

export interface Workspace extends BaseEntity {
  name: string;
  workspace_type: WorkspaceType;
  show_gift_addresses: boolean;
  is_owner: boolean;
  is_admin: boolean;
  role: WorkspaceRole | null;
  member_count: number;
  has_company_profile: boolean;
  business_initial_use_case: string | null;
}

export interface WorkspaceWithMembers extends Workspace {
  members: WorkspaceMember[];
}

export interface WorkspaceWithCompany extends Workspace {
  company_profile: CompanyProfile | null;
}

export interface WorkspaceMember {
  id: number;
  user_id: number;
  email: string;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  safe_name: string;
  role: WorkspaceRole;
  created_at: string;
}

export interface CompanyProfile extends BaseEntity {
  name: string;
  website: string | null;
  address: string | null;
  tax_metadata: Record<string, unknown>;
}

// =============================================================================
// Address
// =============================================================================

export interface Address extends BaseEntity {
  label: string;
  street_line_1: string;
  street_line_2: string | null;
  city: string;
  state: string | null;
  postal_code: string;
  country: string;
  is_default: boolean;
  formatted_address: string;
  formatted_address_single_line: string;
}

export interface CreateAddressRequest {
  address: {
    label: string;
    street_line_1: string;
    street_line_2?: string;
    city: string;
    state?: string;
    postal_code: string;
    country?: string;
    is_default?: boolean;
  };
}

export interface UpdateAddressRequest {
  address: Partial<CreateAddressRequest["address"]>;
}

export type AddressesResponse = Address[];

export interface RecipientWithShipping {
  person: Person;
  shipping_address: Address | null;
}

export interface WorkspaceInvite {
  id: number;
  token: string;
  role: WorkspaceRole;
  email: string | null;
  expires_at: string;
  invite_url: string;
  invited_by_name: string;
  is_valid: boolean;
  created_at: string;
}

export interface WorkspaceInviteDetails {
  workspace: {
    id: number;
    name: string;
    workspace_type: WorkspaceType;
  };
  role: WorkspaceRole;
  expires_at: string;
}

// Request types
export interface CreateWorkspaceRequest {
  workspace: {
    name: string;
    workspace_type: WorkspaceType;
  };
  company_name?: string;
  business_use_case?: string;
}

export interface UpdateWorkspaceRequest {
  workspace: {
    name?: string;
    show_gift_addresses?: boolean;
  };
}

export interface CreateWorkspaceInviteRequest {
  workspace_invite?: {
    role?: WorkspaceRole;
    email?: string;
  };
}

export interface UpdateWorkspaceMembershipRequest {
  workspace_membership: {
    role: WorkspaceRole;
  };
}

export interface UpdateCompanyProfileRequest {
  company_profile: {
    name?: string;
    website?: string;
    address?: string;
    tax_metadata?: Record<string, unknown>;
  };
}

// Response types
export type WorkspacesResponse = Workspace[];
export type WorkspaceMembersResponse = WorkspaceMember[];
export type WorkspaceInvitesResponse = WorkspaceInvite[];

export interface CreateWorkspaceInviteResponse {
  invite_token: string;
  invite_url: string;
  expires_at: string;
}

// API Endpoints for workspaces
export const WORKSPACE_API_ENDPOINTS = {
  // Workspaces
  workspaces: "/workspaces",
  workspace: (id: number) => `/workspaces/${id}`,

  // Memberships
  memberships: (workspaceId: number) => `/workspaces/${workspaceId}/memberships`,
  membership: (workspaceId: number, membershipId: number) =>
    `/workspaces/${workspaceId}/memberships/${membershipId}`,

  // Invites
  invites: (workspaceId: number) => `/workspaces/${workspaceId}/invites`,
  regenerateInvite: (workspaceId: number) =>
    `/workspaces/${workspaceId}/invites/regenerate`,

  // Company Profile
  companyProfile: (workspaceId: number) =>
    `/workspaces/${workspaceId}/company_profile`,

  // Addresses
  addresses: (workspaceId: number) => `/workspaces/${workspaceId}/addresses`,
  address: (workspaceId: number, addressId: number) =>
    `/workspaces/${workspaceId}/addresses/${addressId}`,
  setDefaultAddress: (workspaceId: number, addressId: number) =>
    `/workspaces/${workspaceId}/addresses/${addressId}/set_default`,

  // Public invite endpoints
  workspaceInvite: (token: string) => `/workspace_invite/${token}`,
  acceptWorkspaceInvite: (token: string) => `/workspace_invite/${token}/accept`,
} as const;

// =============================================================================
// Import/Export
// =============================================================================

export interface ImportPeopleResult {
  created: number;
  skipped: number;
  addresses_created: number;
  addresses_skipped: number;
  errors: string[];
  people: Person[];
}

export interface ImportGiftsResult {
  created: number;
  people_created: number;
  errors: string[];
  gifts: Gift[];
}

// =============================================================================
// Wishlists (Standalone)
// =============================================================================

export type WishlistVisibility = "private" | "workspace" | "shared";
export type WishlistItemPriority = 0 | 1 | 2; // normal, high, most_wanted
export type ClaimStatus = "reserved" | "purchased";

export interface Wishlist extends BaseEntity {
  name: string;
  description: string | null;
  visibility: WishlistVisibility;
  target_date: string | null;
  user_id: number;
  workspace_id: number;
  is_owner: boolean;
  share_token: string | null;
  share_url: string | null;
  item_count: number;
  claimed_count: number;
  owner: {
    id: number;
    name: string;
    image_url: string | null;
  };
  // Owner only: the exchanges that show this list to a Secret Santa.
  exchanges?: WishlistExchangeRef[];
}

export interface WishlistExchangeRef {
  id: number;
  name: string;
  slug: string;
  status: string;
}

export interface WishlistWithItems extends Wishlist {
  wishlist_items: StandaloneWishlistItem[];
  /** Set on the public share page when the signed-in viewer owns the list. */
  viewer_is_owner?: boolean;
}

export interface StandaloneWishlistItem extends BaseEntity {
  wishlist_id: number;
  name: string;
  notes: string | null;
  url: string | null;
  price_min: string | null;
  price_max: string | null;
  price_display: string | null;
  priority: WishlistItemPriority;
  quantity: number;
  available_quantity: number;
  claimed_quantity: number;
  position: number;
  image_url: string | null;
  /** The picture to show: an uploaded photo, else image_url. Older APIs leave it out. */
  photo_url?: string | null;
  archived_at: string | null;
  is_available: boolean;
  my_claim: WishlistItemClaim | null;
  claim_count: number;
  claims: WishlistItemClaim[] | Array<{ status: ClaimStatus; quantity: number }>;
}

export interface WishlistItemClaim extends BaseEntity {
  wishlist_item_id: number;
  status: ClaimStatus;
  quantity: number;
  message: string | null;
  claimed_at: string;
  purchased_at: string | null;
  is_guest: boolean;
  claimer: {
    id?: number;
    name: string;
    image_url?: string | null;
    is_guest: boolean;
  };
  claim_token?: string; // Only present in guest management view
}

// Request types
export interface CreateWishlistRequest {
  wishlist: {
    name: string;
    description?: string;
    visibility?: WishlistVisibility;
    target_date?: string;
  };
}

export interface UpdateWishlistRequest {
  wishlist: Partial<CreateWishlistRequest["wishlist"]>;
}

export interface CreateStandaloneWishlistItemRequest {
  wishlist_item: {
    name: string;
    notes?: string;
    url?: string;
    price_min?: number;
    price_max?: number;
    priority?: WishlistItemPriority;
    quantity?: number;
    image_url?: string;
  };
}

export interface UpdateStandaloneWishlistItemRequest {
  wishlist_item: Partial<CreateStandaloneWishlistItemRequest["wishlist_item"]>;
}

export interface ClaimItemRequest {
  quantity?: number;
  purchased?: boolean;
}

export interface GuestClaimRequest {
  claim: {
    claimer_name: string;
    claimer_email: string;
    quantity?: number;
    purchased?: boolean;
  };
}

export interface UpdateGuestClaimRequest {
  claim: {
    status?: ClaimStatus;
    claimer_name?: string;
    message?: string;
    purchased?: boolean;
  };
}

// Response types
export type WishlistsResponse = Wishlist[];
export type StandaloneWishlistItemsResponse = StandaloneWishlistItem[];
export type WishlistClaimsResponse = WishlistItemClaim[];

export interface ShareWishlistResponse {
  share_token: string;
  share_url: string;
  visibility: WishlistVisibility;
}

export interface GuestClaimResponse {
  message: string;
  claim_id: number;
}

export interface GuestClaimDetailsResponse {
  claim: WishlistItemClaim;
  item: StandaloneWishlistItem;
  wishlist: {
    name: string;
    target_date: string | null;
    owner: { name: string };
  };
}

// API Endpoints for wishlists
export const WISHLIST_API_ENDPOINTS = {
  // Wishlists (authenticated)
  wishlists: "/wishlists",
  wishlist: (id: number) => `/wishlists/${id}`,
  shareWishlist: (id: number) => `/wishlists/${id}/share`,
  revokeShare: (id: number) => `/wishlists/${id}/revoke_share`,

  // Wishlist Items
  wishlistItems: (wishlistId: number) => `/wishlists/${wishlistId}/wishlist_items`,
  wishlistItem: (wishlistId: number, itemId: number) =>
    `/wishlists/${wishlistId}/wishlist_items/${itemId}`,
  reorderItems: (wishlistId: number) => `/wishlists/${wishlistId}/wishlist_items/reorder`,
  claimItem: (wishlistId: number, itemId: number) =>
    `/wishlists/${wishlistId}/wishlist_items/${itemId}/claim`,
  unclaimItem: (wishlistId: number, itemId: number) =>
    `/wishlists/${wishlistId}/wishlist_items/${itemId}/unclaim`,
  markPurchased: (wishlistId: number, itemId: number) =>
    `/wishlists/${wishlistId}/wishlist_items/${itemId}/mark_purchased`,

  // Public endpoints (no auth)
  publicWishlist: (token: string) => `/w/${token}`,
  publicClaimItem: (token: string, itemId: number) => `/w/${token}/items/${itemId}/claim`,

  // Guest claim management (no auth)
  guestClaim: (token: string) => `/claim/${token}`,
} as const;

// =============================================================================
// API Keys (for MCP server and other integrations)
// =============================================================================

export type ApiKeyScope = "read" | "write" | "admin";

export interface ApiKey {
  id: number;
  name: string;
  key_prefix: string; // "ng_xxxxxxxx..." (masked)
  scopes: ApiKeyScope[];
  last_used_at: string | null;
  expires_at: string | null;
  created_at: string;
}

export interface CreateApiKeyRequest {
  name: string;
  scopes?: ApiKeyScope[];
  expires_at?: string;
}

export interface CreateApiKeyResponse {
  api_key: ApiKey;
  raw_key: string;
  message: string;
}

export type ApiKeysResponse = ApiKey[];

export const API_KEY_ENDPOINTS = {
  apiKeys: "/api_keys",
  apiKey: (id: number) => `/api_keys/${id}`,
} as const;

// =============================================================================
// OAuth Connections (for connected AI assistants and MCP clients)
// =============================================================================

export interface OAuthConnection {
  id: number;
  client_name: string;
  client_id: string;
  client_uri: string | null;
  logo_uri: string | null;
  scopes: ApiKeyScope[];
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
}

export type OAuthConnectionsResponse = OAuthConnection[];

export const OAUTH_CONNECTION_ENDPOINTS = {
  oauthConnections: "/oauth/connections",
  oauthConnection: (clientId: string) => `/oauth/connections/${clientId}`,
} as const;

// =============================================================================
// First-party analytics
// =============================================================================

export type AnalyticsPlatform = "web" | "ios" | "android" | "unknown";
export type AnalyticsProperties = Record<string, boolean | number | string | null | undefined>;

export interface AnalyticsAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  fbclid?: string;
  msclkid?: string;
  ttclid?: string;
}

export interface AnalyticsEventInput {
  event_id: string;
  event_name: string;
  occurred_at: string;
  anonymous_id: string;
  session_id: string;
  platform: AnalyticsPlatform;
  path?: string;
  title?: string;
  referrer?: string;
  landing_page?: string;
  attribution?: AnalyticsAttribution;
  properties?: AnalyticsProperties;
}

export interface AnalyticsIngestionResponse {
  accepted: number;
  duplicates: number;
  rejected: number;
  suppressed?: boolean;
}
