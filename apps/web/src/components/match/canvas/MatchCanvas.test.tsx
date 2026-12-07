import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Gift, GiftStatus, Holiday, MatchArrangement, Person } from "@niftygifty/types";
import { toast } from "sonner";
import { matchArrangementsService } from "@/services";
import { darkOnlyClasses } from "@/test/dark-only";
import { skipTopLayerCheck } from "../skip-top-layer-check";
import { MatchCanvas } from "./MatchCanvas";

vi.mock("@/services", () => ({
  giftsService: { update: vi.fn() },
  peopleService: { create: vi.fn() },
  matchArrangementsService: { create: vi.fn(), update: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() } }));

const holiday = { id: 1, name: "Christmas" } as Holiday;
const [jack, emma, ruby] = [
  { id: 7, name: "Jack" },
  { id: 8, name: "Emma" },
  { id: 9, name: "Ruby" },
] as Person[];
const people = [jack, emma, ruby];
const statuses = [
  { id: 1, name: "Idea", position: 0 },
  { id: 2, name: "Purchased", position: 1 },
] as GiftStatus[];

function giftFor(id: number, name: string, person: Person, statusId = 1) {
  return {
    id,
    name,
    description: null,
    link: null,
    cost: "20.00",
    gift_status_id: statusId,
    gift_status: statuses.find((s) => s.id === statusId),
    recipients: [person],
    givers: [],
  } as unknown as Gift;
}

const gifts = [
  giftFor(1, "Lego", jack),
  giftFor(2, "Puzzle", jack),
  giftFor(3, "Bike", jack, 2),
  giftFor(4, "Scarf", emma),
  giftFor(5, "Boots", emma),
  giftFor(6, "Pen", jack),
  giftFor(7, "Ink", jack),
  giftFor(8, "Doll", ruby),
];

const arrangement = {
  id: 3,
  holiday_id: 1,
  person_ids: [7, 8],
  slots: [
    { id: 1, person_id: 7, gift_id: 1, group_key: null, row_index: 0 },
    { id: 2, person_id: 8, gift_id: 4, group_key: null, row_index: 0 },
    { id: 3, person_id: 7, gift_id: 3, group_key: null, row_index: 1 },
  ],
  groupings: [{ id: "set", label: "Pen set", person_id: 7, gift_ids: [6, 7] }],
  sections: [{ id: "nana", title: "From Nana", row_index: 4 }],
} as unknown as MatchArrangement;

// Radix Popover and cmdk measure and scroll; jsdom implements neither.
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
beforeEach(() => {
  skipTopLayerCheck();
  vi.clearAllMocks();
  vi.mocked(toast.success).mockReturnValue("toast-id");
  // The server echoes what it was sent, giving new rows ids.
  vi.mocked(matchArrangementsService.update).mockImplementation(async (id, data) => ({
    ...arrangement,
    id,
    person_ids: data.person_ids ?? arrangement.person_ids,
    groupings: data.groupings ?? [],
    sections: data.sections ?? [],
    slots: (data.slots ?? []).map((s, i) => ({ ...s, id: s.id || 100 + i, group_key: s.group_key ?? null })),
  }) as MatchArrangement);
});

function renderCanvas(current: MatchArrangement | null = arrangement, list: Gift[] = gifts) {
  render(
    <MatchCanvas
      holiday={holiday}
      gifts={list}
      people={people}
      statuses={statuses}
      arrangement={current}
      onGiftsChange={vi.fn()}
      onPeopleChange={vi.fn()}
    />
  );
}

const tray = () => within(screen.getByRole("complementary", { name: "Gifts to place" }));
const boardRegion = () => within(screen.getByRole("region", { name: "Matching board" }));
const pickUp = (name: string) => screen.getByRole("button", { name: `Pick up ${name}` });

/** What the last save sent, as "person:row:gift-or-bundle". */
async function lastSave() {
  await waitFor(() => expect(matchArrangementsService.update).toHaveBeenCalled());
  const [, data] = vi.mocked(matchArrangementsService.update).mock.calls.at(-1)!;
  return {
    ...data,
    placed: (data.slots ?? []).map((s) => `${s.person_id}:${s.row_index}:${s.gift_id ?? s.group_key}`).sort(),
  };
}

describe("matching canvas", () => {
  it("shows placed gifts on the board and the rest in the tray", () => {
    renderCanvas();

    expect(boardRegion().getByRole("button", { name: "Pick up Lego" })).toBeTruthy();
    expect(boardRegion().getByRole("button", { name: "Pick up Scarf" })).toBeTruthy();
    expect(boardRegion().queryByRole("button", { name: "Pick up Puzzle" })).toBeNull();
    expect(tray().getByRole("button", { name: "Pick up Puzzle" })).toBeTruthy();
    expect(tray().getByRole("button", { name: "Pick up Pen set" })).toBeTruthy();
    expect(tray().getByRole("button", { name: "Pick up Boots" })).toBeTruthy();
  });

  it("shows each column's gift count and total, and names its sections", () => {
    renderCanvas();

    expect(boardRegion().getByText("2 gifts · $40")).toBeTruthy();
    expect(boardRegion().getByText("1 gift · $20")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Section name" })).toHaveProperty("value", "From Nana");
  });

  it("offers people who are off the board, with how many gifts they have", () => {
    renderCanvas();

    expect(tray().getByRole("button", { name: "Add Ruby to the board" }).textContent).toContain("1");
    expect(boardRegion().queryByRole("button", { name: "Pick up Doll" })).toBeNull();
  });

  it("puts a picked-up gift in the row that is clicked", async () => {
    renderCanvas();

    fireEvent.click(pickUp("Puzzle"));
    fireEvent.click(screen.getByRole("button", { name: "Put Puzzle in row 3" }));

    expect(boardRegion().getByRole("button", { name: "Pick up Puzzle" })).toBeTruthy();
    expect((await lastSave()).placed).toEqual(["7:0:1", "7:1:3", "7:2:2", "8:0:4"]);
    expect(screen.queryByRole("status", { name: "Picked-up gift" })).toBeNull();
  });

  it("pushes the gifts underneath down when a gift is inserted on a filled row", async () => {
    renderCanvas();

    fireEvent.click(pickUp("Puzzle"));
    fireEvent.click(screen.getByRole("button", { name: "Put Puzzle here and move Lego down" }));

    const saved = await lastSave();
    expect(saved.placed).toEqual(["7:0:2", "7:1:1", "7:2:3", "8:0:4"]);
    // A moved gift is saved as a new row, so the API never sees two gifts in one row.
    expect(saved.slots?.filter((s) => s.person_id === 7).map((s) => s.id ?? 0)).toEqual([0, 0, 0]);
  });

  it("swaps two placed gifts", async () => {
    renderCanvas();

    fireEvent.click(pickUp("Lego"));
    fireEvent.click(screen.getByRole("button", { name: "Swap Lego with Bike" }));

    expect((await lastSave()).placed).toEqual(["7:0:3", "7:1:1", "8:0:4"]);
  });

  it("sends a placed gift back to the tray", async () => {
    renderCanvas();

    fireEvent.click(pickUp("Lego"));
    fireEvent.click(screen.getByRole("button", { name: "Back to tray" }));

    expect(tray().getByRole("button", { name: "Pick up Lego" })).toBeTruthy();
    expect((await lastSave()).placed).toEqual(["7:1:3", "8:0:4"]);
  });

  it("places a bundle as one card", async () => {
    renderCanvas();

    fireEvent.click(pickUp("Pen set"));
    fireEvent.click(screen.getByRole("button", { name: "Put Pen set in row 3" }));

    expect((await lastSave()).placed).toContain("7:2:set");
  });

  it("bundles two of a person's tray gifts and offers to undo it", async () => {
    renderCanvas();

    fireEvent.click(pickUp("Puzzle"));
    fireEvent.click(screen.getByRole("button", { name: "Bundle Puzzle with Pen set" }));

    const saved = await lastSave();
    expect(saved.groupings?.map((g) => [...g.gift_ids].sort())).toEqual([[2, 6, 7]]);
    expect(toast.success).toHaveBeenCalled();
  });

  it("places all of a person's tray gifts at once", async () => {
    renderCanvas();

    fireEvent.click(screen.getByRole("button", { name: "Place all of Emma's gifts" }));

    expect((await lastSave()).placed).toEqual(["7:0:1", "7:1:3", "8:0:4", "8:1:5"]);
  });

  it("undoes and redoes a change", async () => {
    renderCanvas();
    fireEvent.click(pickUp("Lego"));
    fireEvent.click(screen.getByRole("button", { name: "Back to tray" }));
    expect(boardRegion().queryByRole("button", { name: "Pick up Lego" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(boardRegion().getByRole("button", { name: "Pick up Lego" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(boardRegion().queryByRole("button", { name: "Pick up Lego" })).toBeNull();
    await waitFor(() => expect(matchArrangementsService.update).toHaveBeenCalled());
  });

  it("adds a section divider and saves its name", async () => {
    renderCanvas();

    fireEvent.click(screen.getByRole("button", { name: "Add section" }));
    const names = screen.getAllByRole("textbox", { name: "Section name" });
    expect(names).toHaveLength(2);
    fireEvent.change(names[1], { target: { value: "From Grandma" } });
    fireEvent.blur(names[1]);

    await waitFor(async () =>
      expect((await lastSave()).sections?.map((s) => s.title)).toEqual(["From Nana", "From Grandma"])
    );
  });

  it("removes a section divider without touching the gifts", async () => {
    renderCanvas();

    fireEvent.click(screen.getByRole("button", { name: "Remove the From Nana section divider" }));

    const saved = await lastSave();
    expect(saved.sections).toEqual([]);
    expect(saved.placed).toEqual(["7:0:1", "7:1:3", "8:0:4"]);
  });

  it("adds a person from the tray as a new column", async () => {
    renderCanvas();

    fireEvent.click(tray().getByRole("button", { name: "Add Ruby to the board" }));

    expect(boardRegion().getByRole("heading", { name: "Ruby" })).toBeTruthy();
    expect((await lastSave()).person_ids).toEqual([7, 8, 9]);
  });

  it("creates the arrangement on the first change to a new board", async () => {
    vi.mocked(matchArrangementsService.create).mockResolvedValue({
      ...arrangement,
      person_ids: [],
      slots: [],
      groupings: [],
      sections: [],
    } as unknown as MatchArrangement);
    renderCanvas(null);
    expect(screen.getByText("Who are you matching gifts for?")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Add everyone with gifts/ }));

    await waitFor(() => expect(matchArrangementsService.create).toHaveBeenCalledTimes(1));
    expect((await lastSave()).person_ids).toEqual([7, 8, 9]);
  });

  it("says when a save fails and keeps the change on screen", async () => {
    vi.mocked(matchArrangementsService.update).mockRejectedValue(new Error("offline"));
    renderCanvas();

    fireEvent.click(pickUp("Puzzle"));
    fireEvent.click(screen.getByRole("button", { name: "Put Puzzle in row 3" }));

    expect(await screen.findByRole("button", { name: /Not saved/ })).toBeTruthy();
    expect(boardRegion().getByRole("button", { name: "Pick up Puzzle" })).toBeTruthy();
    expect(toast.error).toHaveBeenCalled();
  });

  it("opens the gift when its card is double-clicked", () => {
    renderCanvas();

    fireEvent.doubleClick(pickUp("Lego"));

    expect(within(screen.getByRole("dialog")).getByText("Lego")).toBeTruthy();
  });

  it("marks a bought gift", () => {
    renderCanvas();

    const bought = pickUp("Bike").parentElement!;
    const idea = pickUp("Lego").parentElement!;
    expect(bought.className).toContain("emerald");
    expect(idea.className).not.toContain("emerald");
  });
});

// Drop targets, drag states and the drag overlay only exist mid-drag, and hover
// classes never reach the DOM check, so read the classes from the source as well.
function classesInSource(file: string) {
  return readFileSync(join(__dirname, `${file}.tsx`), "utf8")
    .split(/[\s"'`]+/)
    .map((token) => token.replace(/^hover:/, ""));
}

// darkOnlyClasses stops at -400 for some hues. Any pale accent fails on white.
const PALE_ACCENT = /^text-(violet|fuchsia|amber|red|emerald|sky|blue)-[1-4]00$/;

describe("in the light Apple theme", () => {
  it("uses no dark-only colours with gifts, bundles and sections on screen", () => {
    renderCanvas();
    expect(darkOnlyClasses(document.body)).toEqual([]);
  });

  it("uses no dark-only colours while a gift is picked up", () => {
    renderCanvas();
    fireEvent.click(pickUp("Puzzle"));
    expect(screen.getByRole("status", { name: "Picked-up gift" })).toBeTruthy();
    expect(darkOnlyClasses(document.body)).toEqual([]);
  });

  it("uses no dark-only colours on an empty board", () => {
    renderCanvas(null);
    expect(darkOnlyClasses(document.body)).toEqual([]);
  });

  it.each(["MatchCanvas", "CanvasBoard", "CanvasCard", "CanvasTray", "CanvasToolbar", "AddPersonPopover"])(
    "%s has no dark-only colour in any state",
    (file) => {
      const classes = classesInSource(file);
      const holder = document.createElement("div");
      holder.append(Object.assign(document.createElement("div"), { className: classes.join(" ") }));

      expect(darkOnlyClasses(holder)).toEqual([]);
      expect(classes.filter((name) => PALE_ACCENT.test(name))).toEqual([]);
    }
  );
});
