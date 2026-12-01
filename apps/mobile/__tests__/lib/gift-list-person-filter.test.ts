import { act, renderHook } from "@testing-library/react-native";
import type { Gift } from "@niftygifty/types";
import { useGiftListDetailController } from "@/lib/controllers/lists";
import { setSessionPersonFilter } from "@/lib/gift-person-filter-session";

let mockListId = "1";
let mockGifts: Gift[] = [];
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({ useLocalSearchParams: () => ({ id: mockListId }), useRouter: () => mockRouter }));
jest.mock("@react-navigation/native", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => jest.requireActual("react").useEffect(effect, [effect]),
}));
jest.mock("@/lib/use-api", () => ({
  useServices: () => ({
    holidays: { getById: async () => ({ id: 1, name: "Christmas" }) },
    gifts: { getAll: async () => mockGifts, delete: async () => undefined },
    giftStatuses: { getAll: async () => [] },
  }),
}));
jest.mock("@/lib/analytics", () => ({ useAnalytics: () => jest.fn() }));
jest.mock("@/lib/haptics", () => ({ haptics: { selection: jest.fn(), success: jest.fn(), error: jest.fn() } }));
jest.mock("expo-clipboard", () => ({ getStringAsync: jest.fn() }));

const ann = { id: 1, name: "Ann" };
const bob = { id: 2, name: "Bob" };
function gift(id: number, recipients: { id: number; name: string }[], cost: string | null = null): Gift {
  return { id, name: `Gift ${id}`, cost, description: null, link: null, gift_status_id: 1, recipients, givers: [] } as unknown as Gift;
}

async function load(listId = "1") {
  mockListId = listId;
  const hook = renderHook(useGiftListDetailController);
  await act(async () => {});
  return hook;
}

const ids = (gifts: Gift[]) => gifts.map((g) => g.id);

describe("gift list person filter", () => {
  beforeEach(() => {
    mockGifts = [gift(1, []), gift(2, [ann], "5"), gift(3, [bob], "10"), gift(4, [bob], "30")];
    [1, 2].forEach((id) => setSessionPersonFilter(id, null));
  });

  it("sorts chips by gift count then name, with No one yet last", async () => {
    const { result } = await load();
    expect(result.current.personChips.map((chip) => [chip.name, chip.count])).toEqual([
      ["Bob", 2], ["Ann", 1], ["No one yet", 1],
    ]);
  });

  it("orders the unfiltered list by person, most gifts first", async () => {
    const { result } = await load();
    expect(result.current.personFilter).toBeNull();
    expect(ids(result.current.filteredGifts)).toEqual([3, 4, 2, 1]);
  });

  it("filters to a person, summarises them, and clears on a second tap", async () => {
    const { result } = await load();
    await act(async () => result.current.selectPerson(2));
    expect(ids(result.current.filteredGifts)).toEqual([3, 4]);
    expect(result.current.selectedPersonSummary).toBe("Bob: 2 gifts · $40.00 total · $10.00-$30.00 each");
    expect(result.current.hasActiveFilters).toBe(true);

    await act(async () => result.current.selectPerson(null));
    expect(result.current.filteredGifts).toHaveLength(4);
    expect(result.current.selectedPersonSummary).toBeNull();
  });

  it("shows unassigned gifts under No one yet", async () => {
    const { result } = await load();
    await act(async () => result.current.selectPerson("none"));
    expect(ids(result.current.filteredGifts)).toEqual([1]);
    expect(result.current.selectedPersonSummary).toBe("No one yet: 1 gift");
  });

  it("recomputes counts when a gift is deleted and drops a person with none left", async () => {
    const { result } = await load();
    await act(async () => result.current.selectPerson(1));
    await act(async () => result.current.handleDeleteGift(2));
    expect(result.current.personChips.map((chip) => chip.name)).toEqual(["Bob", "No one yet"]);
    expect(result.current.personFilter).toBeNull();
    expect(result.current.filteredGifts).toHaveLength(3);
  });

  it("clearFilters resets the person filter too", async () => {
    const { result } = await load();
    await act(async () => result.current.selectPerson(2));
    await act(async () => result.current.clearFilters());
    expect(result.current.personFilter).toBeNull();
  });

  it("remembers the choice per list for the session", async () => {
    const first = await load("1");
    await act(async () => first.result.current.selectPerson(2));
    first.unmount();

    const again = await load("1");
    expect(again.result.current.personFilter).toBe(2);
    again.unmount();

    const other = await load("2");
    expect(other.result.current.personFilter).toBeNull();
  });
});
