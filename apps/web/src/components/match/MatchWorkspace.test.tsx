import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Gift, MatchArrangement, Person } from "@niftygifty/types";
import { toast } from "sonner";
import { giftsService, matchArrangementsService } from "@/services";
import { darkOnlyClasses } from "@/test/dark-only";
import { MatchWorkspace } from "./MatchWorkspace";
import { skipTopLayerCheck } from "./skip-top-layer-check";

vi.mock("@/services", () => ({
  giftsService: { update: vi.fn() },
  peopleService: { create: vi.fn() },
  matchArrangementsService: { create: vi.fn(), update: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() } }));

const people = [
  { id: 7, name: "Alex" },
  { id: 8, name: "Sam" },
  { id: 9, name: "Priya" },
] as Person[];

const sharedGift = {
  id: 1,
  name: "Board game",
  description: null,
  link: null,
  cost: "40.00",
  gift_status: { name: "Idea" },
  recipients: [{ id: 7, name: "Alex" }, { id: 8, name: "Sam" }],
  givers: [{ id: 9, name: "Priya" }],
} as unknown as Gift;

const arrangement = {
  id: 3,
  person_ids: [7, 8],
  slots: [],
  groupings: [],
} as unknown as MatchArrangement;

// Radix Popover and cmdk measure and scroll; jsdom implements neither.
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
beforeEach(() => {
  skipTopLayerCheck();
  vi.mocked(toast.success).mockReturnValue("toast-id");
  // The server echoes what it was sent, giving new rows ids.
  vi.mocked(matchArrangementsService.update).mockImplementation(async (id, data) => ({
    ...arrangement,
    id,
    person_ids: data.person_ids ?? arrangement.person_ids,
    groupings: data.groupings ?? [],
    slots: (data.slots ?? []).map((s, i) => ({ ...s, id: s.id ?? 100 + i, group_key: s.group_key ?? null })),
  }) as MatchArrangement);
});

function renderWorkspace(gifts: Gift[] = [sharedGift], current: MatchArrangement = arrangement) {
  render(
    <MatchWorkspace
      holidayId={1}
      gifts={gifts}
      people={people}
      statuses={[]}
      arrangement={current}
      onArrangementChange={vi.fn()}
      onGiftsChange={vi.fn()}
      onPeopleChange={vi.fn()}
    />
  );
}

function giftFor(id: number, name: string, person: Person) {
  return { ...sharedGift, id, name, recipients: [person], givers: [] } as unknown as Gift;
}

const [alex, sam] = people;

// A shared gift, plus a gift and a group both placed in a slot and left in the pool.
const everyGift = [
  sharedGift,
  giftFor(2, "Lego", alex),
  giftFor(3, "Socks", sam),
  giftFor(4, "Mug", sam),
  giftFor(5, "Book", alex),
  giftFor(6, "Pen", alex),
  giftFor(10, "Scarf", alex),
];

const fullArrangement = {
  ...arrangement,
  slots: [
    { id: 1, person_id: 7, gift_id: 2, group_key: null, row_index: 0 },
    { id: 2, person_id: 8, gift_id: null, group_key: "placed", row_index: 0 },
  ],
  groupings: [
    { id: "placed", label: "Sam bundle", person_id: 8, gift_ids: [3, 4] },
    { id: "pooled", label: "Alex bundle", person_id: 7, gift_ids: [5, 6] },
  ],
} as unknown as MatchArrangement;

// Drop targets, drag states and the drag overlay only exist mid-drag, and hover
// classes never reach the DOM check, so read the classes from the source as well.
function classesInSource(file: string) {
  return readFileSync(join(__dirname, `${file}.tsx`), "utf8")
    .split(/[\s"'`]+/)
    .map((token) => token.replace(/^hover:/, ""));
}

// darkOnlyClasses stops at -400 for some hues. Any pale accent fails on white.
const PALE_ACCENT = /^text-(violet|fuchsia|amber|red)-[1-4]00$/;

describe("in the light Apple theme", () => {
  it("uses no dark-only colours with every kind of item on screen", () => {
    renderWorkspace(everyGift, fullArrangement);
    expect(screen.getByText("Scarf")).toBeTruthy();
    expect(screen.getByText("Sam bundle")).toBeTruthy();
    expect(darkOnlyClasses(document.body)).toEqual([]);
  });

  it("uses no dark-only colours before two people are chosen", () => {
    renderWorkspace([], { ...arrangement, person_ids: [7] } as MatchArrangement);
    expect(screen.getByText("Select at least 2 people to start matching gifts")).toBeTruthy();
    expect(darkOnlyClasses(document.body)).toEqual([]);
  });

  it("uses no dark-only colours in the manage group dialog", () => {
    renderWorkspace(everyGift, fullArrangement);
    fireEvent.click(screen.getByText("Sam bundle"));
    expect(within(screen.getByRole("dialog")).getByText("Socks")).toBeTruthy();
    expect(darkOnlyClasses(document.body)).toEqual([]);
  });

  it("uses no dark-only colours in the add gift dialog", () => {
    renderWorkspace(everyGift, fullArrangement);
    fireEvent.click(screen.getByRole("button", { name: "+ Add Gift for Alex" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(darkOnlyClasses(document.body)).toEqual([]);
  });

  it.each(["MatchWorkspace", "DroppableSlot", "DraggableGift", "GroupManageModal"])(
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

describe("naming controls", () => {
  const button = (name: string) => screen.getByRole("button", { name });

  it("names the remove button for each person being compared", () => {
    renderWorkspace(everyGift, fullArrangement);
    expect(button("Remove Alex from comparison")).toBeTruthy();
    expect(button("Remove Sam from comparison")).toBeTruthy();
  });

  it("names the add person picker", () => {
    renderWorkspace(everyGift, fullArrangement);
    expect(screen.getByRole("combobox", { name: "Add person" })).toBeTruthy();
  });

  it("names each drag handle after what it moves", () => {
    renderWorkspace(everyGift, fullArrangement);
    for (const item of ["Lego", "Sam bundle", "Scarf", "Alex bundle"]) {
      expect(button(`Move ${item}`)).toBeTruthy();
    }
  });

  it("names the actions on slots, gifts and groups", () => {
    renderWorkspace(everyGift, fullArrangement);
    expect(button("Remove Lego from slot")).toBeTruthy();
    expect(button("Remove Sam bundle from slot")).toBeTruthy();
    expect(button("Edit Scarf")).toBeTruthy();
    expect(button("Rename group Alex bundle")).toBeTruthy();
    expect(button("Split Alex bundle into separate gifts")).toBeTruthy();
    expect(button("Pick Scarf to place")).toBeTruthy();
  });

  it("names the remove buttons in the manage group dialog", () => {
    renderWorkspace(everyGift, fullArrangement);
    fireEvent.click(screen.getByText("Sam bundle"));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Remove Socks from group" })).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Remove Mug from group" })).toBeTruthy();
  });

  it("leaves no button without a name", () => {
    renderWorkspace(everyGift, fullArrangement);
    const unnamed = screen
      .getAllByRole("button")
      .filter((control) => !(control.getAttribute("aria-label") || control.textContent)?.trim());
    expect(unnamed).toEqual([]);
  });
});

function mouseEvent(type: string, clientX: number, clientY = 0) {
  return new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY });
}

// dnd-kit reads coordinates only from real TouchEvents, and jsdom's won't take plain touch objects.
function touchEvent(type: string, clientX: number, clientY = 0) {
  const event = new TouchEvent(type, { bubbles: true, cancelable: true });
  const touches = type === "touchend" ? [] : [{ clientX, clientY }];
  Object.defineProperty(event, "touches", { value: touches });
  Object.defineProperty(event, "changedTouches", { value: [{ clientX, clientY }] });
  return event;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The sensor blocks clicks until 50ms after a drag ends, and a drag left running
// would swallow the next test's click.
async function endDrag(type: "mouseup" | "touchend", target: Node = document) {
  fireEvent(target, type === "mouseup" ? mouseEvent("mouseup", 20) : touchEvent("touchend", 20));
  await wait(60);
}

function lastSavedSlots() {
  const calls = vi.mocked(matchArrangementsService.update).mock.calls;
  return calls[calls.length - 1][1].slots!.map(({ person_id, gift_id, group_key, row_index }) => ({
    person_id,
    gift_id,
    group_key,
    row_index,
  }));
}

describe("drag rows", () => {
  it("keeps a row's other buttons out of the drag handle", () => {
    renderWorkspace(everyGift, fullArrangement);
    const handles = [...document.querySelectorAll('[aria-roledescription="draggable"]')];
    expect(handles.length).toBe(4);
    for (const handle of handles) {
      expect(handle.querySelector("button, a, input, [tabindex]")).toBeNull();
    }
  });

  it.each(["Edit Scarf", "Rename group Alex bundle", "Split Alex bundle into separate gifts", "Remove Lego from slot"])(
    "leaves Enter on %s to that button",
    (name) => {
      renderWorkspace(everyGift, fullArrangement);
      const notTakenByDrag = fireEvent.keyDown(screen.getByRole("button", { name }), { code: "Enter" });
      expect(notTakenByDrag).toBe(true);
    }
  );

  it("starts a keyboard drag from the handle", () => {
    renderWorkspace(everyGift, fullArrangement);
    const notTakenByDrag = fireEvent.keyDown(screen.getByRole("button", { name: "Move Scarf" }), { code: "Space" });
    expect(notTakenByDrag).toBe(false);
  });

  it("still drags by mouse from anywhere on the row", async () => {
    renderWorkspace(everyGift, fullArrangement);
    const handle = screen.getByRole("button", { name: "Move Scarf" });

    fireEvent(screen.getByText("Scarf"), mouseEvent("mousedown", 0));
    fireEvent(document, mouseEvent("mousemove", 20));

    await waitFor(() => expect(handle.getAttribute("aria-pressed")).toBe("true"));
    await endDrag("mouseup");
  });

  it("shows the hover-only edit button when it gets keyboard focus or has no hover", () => {
    renderWorkspace(everyGift, fullArrangement);
    const { className } = screen.getByRole("button", { name: "Edit Scarf" });
    expect(className).toContain("focus:opacity-100");
    expect(className).toContain("[@media(hover:none)]:opacity-100");
  });
});

describe("dragging on a phone", () => {
  it("starts a drag after a short press and hold", async () => {
    renderWorkspace(everyGift, fullArrangement);
    const row = screen.getByText("Scarf");
    const handle = screen.getByRole("button", { name: "Move Scarf" });

    fireEvent(row, touchEvent("touchstart", 0));
    await wait(250);
    const move = touchEvent("touchmove", 0, 30);
    fireEvent(row, move);

    await waitFor(() => expect(handle.getAttribute("aria-pressed")).toBe("true"));
    // Once dragging, the finger moves the gift, not the page.
    expect(move.defaultPrevented).toBe(true);
    await endDrag("touchend", row);
  });

  it("lets a quick swipe over a gift scroll the page", async () => {
    renderWorkspace(everyGift, fullArrangement);
    const row = screen.getByText("Scarf");

    fireEvent(row, touchEvent("touchstart", 0));
    const move = touchEvent("touchmove", 0, 30);
    fireEvent(row, move);
    await wait(250);

    expect(move.defaultPrevented).toBe(false);
    expect(screen.getByRole("button", { name: "Move Scarf" }).getAttribute("aria-pressed")).not.toBe("true");
    await endDrag("touchend", row);
  });

  it("keeps the browser's long-press menu and text selection off draggable rows", () => {
    renderWorkspace(everyGift, fullArrangement);
    for (const handle of document.querySelectorAll('[aria-roledescription="draggable"]')) {
      const row = handle.parentElement!;
      expect(row.className).toContain("select-none");
      expect(row.className).toContain("[-webkit-touch-callout:none]");
    }
  });
});

// jsdom lays nothing out, so give one row a box for the pointer to land in.
function giveRowABox(row: Element) {
  const box = { x: 0, y: 100, left: 0, top: 100, right: 200, bottom: 144, width: 200, height: 44 };
  const empty = { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return { ...(this === row ? box : empty), toJSON: () => ({}) } as DOMRect;
  });
}

async function dragOntoRow(name: string, row: Element) {
  giveRowABox(row);
  fireEvent(screen.getByText(name), mouseEvent("mousedown", 0));
  fireEvent(document, mouseEvent("mousemove", 20));
  await waitFor(() => expect(screen.getByRole("button", { name: `Move ${name}` }).getAttribute("aria-pressed")).toBe("true"));
  fireEvent(document, mouseEvent("mousemove", 100, 120));
  await endDrag("mouseup");
}

const rowHolding = (name: string) =>
  screen.getByRole("button", { name: `Remove ${name} from slot` }).closest(".min-h-\\[44px\\]")!;

describe("dropping a dragged gift", () => {
  it("swaps it into a full row instead of combining the two", async () => {
    renderWorkspace(everyGift, fullArrangement);
    await dragOntoRow("Scarf", rowHolding("Lego"));

    await waitFor(() => expect(matchArrangementsService.update).toHaveBeenCalled());
    expect(lastSavedSlots()).toContainEqual({ person_id: 7, gift_id: 10, group_key: null, row_index: 0 });
    expect(vi.mocked(matchArrangementsService.update).mock.calls[0][1].groupings).toEqual(fullArrangement.groupings);
    expect(screen.getByRole("button", { name: "Pick Lego to place" })).toBeTruthy();
  });

  it("won't put one person's gift in someone else's column", async () => {
    renderWorkspace(everyGift, fullArrangement);
    await dragOntoRow("Scarf", rowHolding("Sam bundle"));

    expect(toast.error).toHaveBeenCalledWith("Scarf is for Alex. Put it in Alex's column.");
    expect(matchArrangementsService.update).not.toHaveBeenCalled();
  });
});

describe("tap to place", () => {
  it("picks a gift up and puts it in the row you tap", async () => {
    renderWorkspace(everyGift, fullArrangement);
    fireEvent.click(screen.getByRole("button", { name: "Pick Scarf to place" }));

    expect(screen.getByRole("status", { name: "Picked-up gift" }).textContent).toContain("Scarf is picked up");
    expect(screen.getByRole("button", { name: "Pick Scarf to place" }).getAttribute("aria-pressed")).toBe("true");
    // Only Alex's rows take Alex's gift.
    expect(screen.getAllByRole("button", { name: /^Put Scarf in row/ })).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Put Scarf in row 2" }));

    await waitFor(() => expect(matchArrangementsService.update).toHaveBeenCalled());
    expect(lastSavedSlots()).toEqual([
      { person_id: 7, gift_id: 2, group_key: null, row_index: 0 },
      { person_id: 8, gift_id: null, group_key: "placed", row_index: 0 },
      { person_id: 7, gift_id: 10, group_key: null, row_index: 1 },
    ]);
    expect(screen.queryByRole("status", { name: "Picked-up gift" })).toBeNull();
    expect(screen.getByRole("button", { name: "Remove Scarf from slot" })).toBeTruthy();
  });

  it("swaps a picked gift into a full row", async () => {
    renderWorkspace(everyGift, fullArrangement);
    fireEvent.click(screen.getByRole("button", { name: "Pick Scarf to place" }));
    fireEvent.click(screen.getByRole("button", { name: "Put Scarf here instead of Lego" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Remove Scarf from slot" })).toBeTruthy());
    expect(lastSavedSlots()).toContainEqual({ person_id: 7, gift_id: 10, group_key: null, row_index: 0 });
    expect(screen.getByRole("button", { name: "Pick Lego to place" })).toBeTruthy();
  });

  it.each([
    ["tapping the gift again", () => fireEvent.click(screen.getByRole("button", { name: "Pick Scarf to place" }))],
    ["Cancel", () => fireEvent.click(screen.getByRole("button", { name: "Cancel" }))],
    ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
  ])("puts the gift down with %s", (_, putDown) => {
    renderWorkspace(everyGift, fullArrangement);
    fireEvent.click(screen.getByRole("button", { name: "Pick Scarf to place" }));
    putDown();
    expect(screen.queryByRole("status", { name: "Picked-up gift" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Put Scarf/ })).toBeNull();
  });

  it("explains how to match", () => {
    renderWorkspace(everyGift, fullArrangement);
    const help = screen.getByRole("region", { name: "How matching works" });
    expect(help.textContent).toContain("Tap a gift under Available Gifts, then tap a row");
    expect(help.textContent).toContain("You can undo it, or split it later");
  });
});

describe("combining gifts", () => {
  it("offers Combine only once a gift is picked up, and only for that person's gifts", () => {
    renderWorkspace(everyGift, fullArrangement);
    expect(screen.queryAllByRole("button", { name: /^Combine/ })).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Pick Scarf to place" }));
    expect(screen.getAllByRole("button", { name: /^Combine/ }).map((b) => b.getAttribute("aria-label"))).toEqual([
      "Combine Scarf with Alex bundle",
    ]);
  });

  it("combines on purpose and can be undone", async () => {
    renderWorkspace(everyGift, fullArrangement);
    fireEvent.click(screen.getByRole("button", { name: "Pick Scarf to place" }));
    fireEvent.click(screen.getByRole("button", { name: "Combine Scarf with Alex bundle" }));

    await waitFor(() => expect(matchArrangementsService.update).toHaveBeenCalledTimes(1));
    expect(vi.mocked(matchArrangementsService.update).mock.calls[0][1].groupings).toContainEqual({
      id: "pooled",
      label: "Alex bundle",
      person_id: 7,
      gift_ids: [5, 6, 10],
    });
    expect(screen.queryByText("Scarf")).toBeNull();

    const [message, options] = vi.mocked(toast.success).mock.calls[0];
    expect(message).toBe("Combined Alex bundle and Scarf");
    const undo = options!.action as { label: string; onClick: () => void };
    expect(undo.label).toBe("Undo");
    undo.onClick();

    await waitFor(() => expect(matchArrangementsService.update).toHaveBeenCalledTimes(2));
    expect(vi.mocked(matchArrangementsService.update).mock.calls[1][1].groupings).toEqual(fullArrangement.groupings);
    await waitFor(() => expect(screen.getByText("Scarf")).toBeTruthy());
  });

  it("drops the undo offer once something else changes", async () => {
    renderWorkspace(everyGift, fullArrangement);
    fireEvent.click(screen.getByRole("button", { name: "Pick Scarf to place" }));
    fireEvent.click(screen.getByRole("button", { name: "Combine Scarf with Alex bundle" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Lego from slot" }));

    expect(toast.dismiss).toHaveBeenCalledWith("toast-id");
  });

  it("splits a bundle back into separate gifts", async () => {
    renderWorkspace(everyGift, fullArrangement);
    fireEvent.click(screen.getByRole("button", { name: "Split Alex bundle into separate gifts" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Pick Book to place" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Pick Pen to place" })).toBeTruthy();
    expect(vi.mocked(matchArrangementsService.update).mock.calls[0][1].groupings).toEqual([
      { id: "placed", label: "Sam bundle", person_id: 8, gift_ids: [3, 4] },
    ]);
  });
});

describe("saving", () => {
  it("applies only the newest save when two finish out of order", async () => {
    const replies: Array<() => void> = [];
    vi.mocked(matchArrangementsService.update).mockImplementation(
      (_id, data) =>
        new Promise((resolve) =>
          replies.push(() => resolve({ ...fullArrangement, slots: data.slots, groupings: data.groupings } as MatchArrangement))
        )
    );
    renderWorkspace(everyGift, fullArrangement);

    fireEvent.click(screen.getByRole("button", { name: "Remove Lego from slot" }));
    fireEvent.click(screen.getByRole("button", { name: "Pick Scarf to place" }));
    fireEvent.click(screen.getByRole("button", { name: "Put Scarf in row 1" }));

    // Saves go one at a time, so the second waits for the first.
    await waitFor(() => expect(replies).toHaveLength(1));
    replies[0]();
    await waitFor(() => expect(replies).toHaveLength(2));
    expect(screen.getByRole("button", { name: "Remove Scarf from slot" })).toBeTruthy();
    replies[1]();
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove Scarf from slot" })).toBeTruthy());
  });
});

describe("editing a shared gift from the workspace", () => {
  it("opens with the gift's people and keeps them on save", async () => {
    vi.mocked(giftsService.update).mockResolvedValue(sharedGift);
    renderWorkspace();

    fireEvent.click(screen.getByRole("button", { name: /Board game/ }));

    const toPicker = screen.getByRole("combobox", { name: "To (Recipients)" });
    const fromPicker = screen.getByRole("combobox", { name: "From (Givers)" });
    expect(within(toPicker.parentElement!).getByRole("button", { name: "Remove Alex" })).toBeTruthy();
    expect(within(toPicker.parentElement!).getByRole("button", { name: "Remove Sam" })).toBeTruthy();
    expect(within(fromPicker.parentElement!).getByRole("button", { name: "Remove Priya" })).toBeTruthy();

    fireEvent.click(toPicker);
    fireEvent.click(screen.getByRole("option", { name: "Priya" }));

    await waitFor(() => expect(giftsService.update).toHaveBeenCalled());
    expect(giftsService.update).toHaveBeenCalledExactlyOnceWith(1, { recipient_ids: [7, 8, 9] });
  });
});
