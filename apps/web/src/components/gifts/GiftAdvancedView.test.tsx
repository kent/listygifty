import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { Gift, GiftStatus } from "@niftygifty/types";
import { darkOnlyClasses } from "@/test/dark-only";
import { makeGift, makePerson } from "@/test/gift-fixtures";
import { giftsService } from "@/services";
import { captureWebEvent } from "@/lib/analytics";
import { GiftAdvancedView, groupGiftsByPerson } from "./GiftAdvancedView";

const mocks = vi.hoisted(() => ({ refreshBillingStatus: vi.fn() }));

vi.mock("@/services", () => ({
  giftsService: { getAll: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ refreshBillingStatus: mocks.refreshBillingStatus }),
}));
vi.mock("@/lib/analytics", () => ({ captureWebEvent: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const statuses = [
  { id: 2, name: "Purchased", position: 2 },
  { id: 1, name: "Idea", position: 1 },
  { id: 3, name: "Done", position: 3 },
] as GiftStatus[];

const ann = makePerson(1, "Ann");
const bob = makePerson(2, "Bob");

function gift(id: number, name: string, recipients = [ann], cost: string | null = null, position = id): Gift {
  return { ...makeGift(id, recipients, cost, position), name, gift_status: statuses[1] };
}

const initial = [
  gift(1, "Scarf", [bob], "20"),
  gift(2, "Puzzle", [bob], "10"),
  gift(3, "Candle", []),
  gift(4, "Board game", [ann, bob]),
  gift(5, "Mug", [ann]),
];

function Harness({ start = initial }: { start?: Gift[] }) {
  const [gifts, setGifts] = useState(start);
  return (
    <>
      <output data-testid="gift-ids">{gifts.map((item) => item.id).join(",")}</output>
      <GiftAdvancedView gifts={gifts} statuses={statuses} holidayId={1} onGiftsChange={setGifts} />
    </>
  );
}

const group = (name: string) => screen.getByRole("region", { name });
const statusButton = (giftName: string, status: string, within_ = screen as Pick<typeof screen, "getAllByRole">) =>
  within(within_.getAllByRole("group", { name: `Status of ${giftName}` })[0]).getByRole("button", { name: status });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.mocked(giftsService.update).mockImplementation(async (id, updates) => ({
    ...initial.find((item) => item.id === id)!,
    ...updates,
  } as Gift));
  vi.mocked(giftsService.delete).mockResolvedValue(undefined as never);
  vi.mocked(giftsService.getAll).mockResolvedValue(initial);
});

describe("grouping", () => {
  it("lists people by name and puts gifts with no recipient last, as Uncategorized", () => {
    render(<Harness />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Ann",
      "Bob",
      "Uncategorized",
    ]);
  });

  it("keeps the list order inside a group and repeats a shared gift under each person", () => {
    render(<Harness />);
    const names = (name: string) =>
      within(group(name)).getAllByRole("listitem").map((row) => row.querySelector("p")?.textContent);
    expect(names("Ann")).toEqual(["Board game", "Mug"]);
    expect(names("Bob")).toEqual(["Scarf", "Puzzle", "Board game"]);
    expect(names("Uncategorized")).toEqual(["Candle"]);
    expect(within(group("Ann")).getByText("Also for Bob")).toBeTruthy();
  });

  it("shows each group's count and total", () => {
    render(<Harness />);
    expect(within(group("Bob")).getByText("3 gifts · $30.00 total · $10.00-$20.00 each")).toBeTruthy();
    expect(within(group("Uncategorized")).getByText("1 gift")).toBeTruthy();
  });

  it("does not reorder groups when one loses gifts", () => {
    const fewer = groupGiftsByPerson(initial.filter((item) => item.id === 5 || item.id === 1 || item.id === 2));
    expect(fewer.map((entry) => entry.name)).toEqual(["Ann", "Bob"]);
  });

  it("says so when the list is empty", () => {
    render(<Harness start={[]} />);
    expect(screen.getByText(/No gifts on this list yet/)).toBeTruthy();
  });
});

describe("setting a status", () => {
  it("offers every status in order, with the current one pressed", () => {
    render(<Harness />);
    const buttons = within(screen.getByRole("group", { name: "Status of Mug" })).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["Idea", "Purchased", "Done"]);
    expect(buttons.map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
  });

  it("saves the clicked status and shows it at once", async () => {
    const save = deferred<Gift>();
    vi.mocked(giftsService.update).mockReturnValueOnce(save.promise);
    render(<Harness />);

    fireEvent.click(statusButton("Mug", "Purchased"));

    expect(statusButton("Mug", "Purchased").getAttribute("aria-pressed")).toBe("true");
    expect(statusButton("Mug", "Idea").getAttribute("aria-pressed")).toBe("false");
    expect(giftsService.update).toHaveBeenCalledWith(5, { gift_status_id: 2 });

    await act(async () => save.resolve({ ...initial[4], gift_status_id: 2, gift_status: statuses[0] }));
    expect(statusButton("Mug", "Purchased").getAttribute("aria-pressed")).toBe("true");
    expect(captureWebEvent).toHaveBeenCalledWith(
      "gift_status_changed",
      expect.objectContaining({ gift_id: 5, from_status_id: 1, to_status_id: 2, source: "advanced_view" })
    );
  });

  it("updates a shared gift under every person it is listed for", () => {
    render(<Harness />);
    fireEvent.click(statusButton("Board game", "Done", within(group("Ann"))));
    expect(statusButton("Board game", "Done", within(group("Bob"))).getAttribute("aria-pressed")).toBe("true");
    expect(giftsService.update).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the current status is clicked", () => {
    render(<Harness />);
    fireEvent.click(statusButton("Mug", "Idea"));
    expect(giftsService.update).not.toHaveBeenCalled();
  });

  it("puts the old status back and says so when the save fails", async () => {
    vi.mocked(giftsService.update).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(giftsService.getAll).mockRejectedValueOnce(new Error("offline"));
    render(<Harness />);

    fireEvent.click(statusButton("Mug", "Done"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't save that change. Please try again."));
    expect(statusButton("Mug", "Idea").getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the last click when two saves answer out of order", async () => {
    const first = deferred<Gift>();
    const second = deferred<Gift>();
    vi.mocked(giftsService.update).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    render(<Harness />);

    fireEvent.click(statusButton("Mug", "Purchased"));
    fireEvent.click(statusButton("Mug", "Done"));
    await act(async () => second.resolve({ ...initial[4], gift_status_id: 3 }));
    await act(async () => first.resolve({ ...initial[4], gift_status_id: 2 }));

    expect(statusButton("Mug", "Done").getAttribute("aria-pressed")).toBe("true");
  });
});

describe("deleting a gift", () => {
  it("asks first, then removes the gift", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Candle" }));

    expect(giftsService.delete).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain('This will permanently remove "Candle" from this gift list.');

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete Gift" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Gift deleted"));
    expect(giftsService.delete).toHaveBeenCalledWith(3);
    expect(screen.getByTestId("gift-ids").textContent).toBe("1,2,4,5");
    expect(screen.queryByRole("region", { name: "Uncategorized" })).toBeNull();
    expect(mocks.refreshBillingStatus).toHaveBeenCalled();
  });

  it("leaves the gift alone on Cancel", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Candle" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));

    expect(giftsService.delete).not.toHaveBeenCalled();
    expect(screen.getByTestId("gift-ids").textContent).toBe("1,2,3,4,5");
  });

  it("warns that a shared gift goes for everyone it is for", () => {
    render(<Harness />);
    fireEvent.click(within(group("Ann")).getByRole("button", { name: "Delete Board game" }));
    expect(screen.getByRole("alertdialog").textContent).toContain(
      "It is for Ann and Bob, so it will be removed for each of them."
    );
  });

  it("puts the gift back and says so when the delete fails", async () => {
    vi.mocked(giftsService.delete).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(giftsService.getAll).mockRejectedValueOnce(new Error("offline"));
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Delete Candle" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete Gift" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't delete that gift. Please try again."));
    expect(within(group("Uncategorized")).getByText("Candle")).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

it("keeps touch targets 44px tall and readable in the light theme", () => {
  const { container } = render(<Harness />);
  expect(statusButton("Mug", "Idea").className).toContain("min-h-11");
  expect(screen.getByRole("button", { name: "Delete Mug" }).className).toContain("h-11");
  expect(darkOnlyClasses(container)).toEqual([]);
});
