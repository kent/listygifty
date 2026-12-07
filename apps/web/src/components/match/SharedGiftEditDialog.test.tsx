import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Gift, GiftStatus, Person } from "@niftygifty/types";
import { toast } from "sonner";
import { giftsService } from "@/services";
import { darkOnlyClasses } from "@/test/dark-only";
import { SharedGiftEditDialog } from "./SharedGiftEditDialog";
import { skipTopLayerCheck } from "./skip-top-layer-check";

vi.mock("@/services", () => ({
  giftsService: { update: vi.fn() },
  peopleService: { create: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
// Radix Select needs pointer capture, which jsdom lacks. A native select has the same contract.
vi.mock("@/components/gifts/StatusCell", () => ({
  StatusCell: ({ id, value, statuses, onChange }: {
    id?: string;
    value: number;
    statuses: GiftStatus[];
    onChange: (id: number) => void;
  }) => (
    <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))}>
      {statuses.map((status) => (
        <option key={status.id} value={status.id}>{status.name}</option>
      ))}
    </select>
  ),
}));

const people = [{ id: 7, name: "Alex" }, { id: 8, name: "Sam" }, { id: 9, name: "Priya" }] as Person[];
const gift = {
  id: 1,
  name: "Lego set",
  description: "The big one",
  link: "https://example.com/lego",
  cost: "40.00",
  gift_status: { name: "Idea" },
  recipients: [{ id: 7 }, { id: 8 }],
  givers: [{ id: 7 }],
} as unknown as Gift;

// Radix Popover and cmdk measure and scroll; jsdom implements neither.
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
beforeEach(skipTopLayerCheck);

function renderDialog(overrides: Partial<Gift> = {}) {
  render(
    <SharedGiftEditDialog
      gift={{ ...gift, ...overrides }}
      people={people}
      open
      onOpenChange={vi.fn()}
      onGiftUpdated={vi.fn()}
      onPersonCreated={vi.fn()}
    />
  );
}

// MatchWorkspace never opens this dialog from inside. It sets a gift and `open`
// follows from that, so Radix's onOpenChange does not fire on the way in.
function openLikeTheParent(openGift: Gift = gift) {
  const props = { people, onOpenChange: vi.fn(), onGiftUpdated: vi.fn(), onPersonCreated: vi.fn() };
  const view = render(<SharedGiftEditDialog {...props} gift={null} open={false} />);
  view.rerender(<SharedGiftEditDialog {...props} gift={openGift} open />);
  return { ...view, props };
}

const To = "To (Recipients)";
const From = "From (Givers)";

function pickerCell(picker: string) {
  return within(screen.getByRole("combobox", { name: picker }).parentElement!);
}

function chosen(picker: string) {
  return pickerCell(picker)
    .queryAllByRole("button", { name: /^Remove / })
    .map((chip) => chip.getAttribute("aria-label"));
}

function pick(picker: string, personName: string) {
  fireEvent.click(screen.getByRole("combobox", { name: picker }));
  fireEvent.click(screen.getByRole("option", { name: personName }));
}

describe("shared gift dialog", () => {
  it("names both people pickers from their visible labels", () => {
    renderDialog();
    expect(screen.getByRole("combobox", { name: "To (Recipients)" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "From (Givers)" })).toBeTruthy();
  });

  it("connects every label to a control", () => {
    renderDialog();
    const labels = [...screen.getByRole("dialog").querySelectorAll("label")];
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      expect(label.control).toBeTruthy();
    }
  });

  it("shows no em dash when a gift has no cost", () => {
    renderDialog({ cost: null } as Partial<Gift>);
    expect(screen.getByRole("dialog").textContent).not.toContain("—");
  });

  it("uses no dark-only colours", () => {
    renderDialog();
    expect(darkOnlyClasses(document.body)).toEqual([]);
  });

  describe("opened through the prop, as MatchWorkspace does", () => {
    it("shows the gift's existing recipients and givers", () => {
      openLikeTheParent();
      expect(chosen(To)).toEqual(["Remove Alex", "Remove Sam"]);
      expect(chosen(From)).toEqual(["Remove Alex"]);
    });

    it("keeps the existing recipients when one more is picked", async () => {
      vi.mocked(giftsService.update).mockResolvedValue(gift);
      openLikeTheParent();
      pick(To, "Priya");
      await waitFor(() => expect(giftsService.update).toHaveBeenCalled());
      expect(giftsService.update).toHaveBeenCalledExactlyOnceWith(1, { recipient_ids: [7, 8, 9] });
    });

    it("keeps the existing givers when one more is picked", async () => {
      vi.mocked(giftsService.update).mockResolvedValue(gift);
      openLikeTheParent();
      pick(From, "Sam");
      await waitFor(() => expect(giftsService.update).toHaveBeenCalled());
      expect(giftsService.update).toHaveBeenCalledExactlyOnceWith(1, { giver_ids: [7, 8] });
    });

    it("only drops the person who was removed", async () => {
      vi.mocked(giftsService.update).mockResolvedValue(gift);
      openLikeTheParent();
      fireEvent.click(pickerCell(To).getByRole("button", { name: "Remove Sam" }));
      await waitFor(() => expect(giftsService.update).toHaveBeenCalled());
      expect(giftsService.update).toHaveBeenCalledExactlyOnceWith(1, { recipient_ids: [7] });
    });

    it("keeps a recipient the people list doesn't include", async () => {
      vi.mocked(giftsService.update).mockResolvedValue(gift);
      openLikeTheParent({ ...gift, recipients: [{ id: 7 }, { id: 99 }] } as unknown as Gift);
      pick(To, "Priya");
      await waitFor(() => expect(giftsService.update).toHaveBeenCalled());
      expect(giftsService.update).toHaveBeenCalledExactlyOnceWith(1, { recipient_ids: [7, 99, 9] });
    });

    it("loads each gift's own people when the parent switches gifts", () => {
      const other = { ...gift, id: 2, recipients: [{ id: 9 }], givers: [{ id: 8 }] } as unknown as Gift;
      const { rerender, props } = openLikeTheParent();
      expect(chosen(To)).toEqual(["Remove Alex", "Remove Sam"]);

      rerender(<SharedGiftEditDialog {...props} gift={other} open />);
      expect(chosen(To)).toEqual(["Remove Priya"]);
      expect(chosen(From)).toEqual(["Remove Sam"]);
    });

    it("reloads from the gift when it is closed and opened again", async () => {
      vi.mocked(giftsService.update).mockResolvedValue(gift);
      const { rerender, props } = openLikeTheParent();
      pick(To, "Priya");
      await waitFor(() => expect(giftsService.update).toHaveBeenCalled());

      rerender(<SharedGiftEditDialog {...props} gift={null} open={false} />);
      const saved = { ...gift, recipients: [{ id: 7 }, { id: 9 }] } as unknown as Gift;
      rerender(<SharedGiftEditDialog {...props} gift={saved} open />);
      expect(chosen(To)).toEqual(["Remove Alex", "Remove Priya"]);
    });

    // The parent never refreshes its gift after a save, so the prop stays a snapshot
    // from when the dialog opened. Falling back to that would forget the first save,
    // and the next save would then delete the person it added.
    it("falls back to the last saved recipients when a later save fails", async () => {
      vi.mocked(giftsService.update).mockResolvedValueOnce(gift).mockRejectedValueOnce(new Error("offline"));
      const { props } = openLikeTheParent();

      pick(To, "Priya");
      await waitFor(() => expect(props.onGiftUpdated).toHaveBeenCalled());

      fireEvent.click(pickerCell(To).getByRole("button", { name: "Remove Alex" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update recipients"));

      await waitFor(() => expect(chosen(To)).toEqual(["Remove Alex", "Remove Sam", "Remove Priya"]));
    });

    it("falls back to the last saved givers when a later save fails", async () => {
      vi.mocked(giftsService.update).mockResolvedValueOnce(gift).mockRejectedValueOnce(new Error("offline"));
      const { props } = openLikeTheParent();

      pick(From, "Sam");
      await waitFor(() => expect(props.onGiftUpdated).toHaveBeenCalled());

      fireEvent.click(pickerCell(From).getByRole("button", { name: "Remove Alex" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update givers"));

      await waitFor(() => expect(chosen(From)).toEqual(["Remove Alex", "Remove Sam"]));
    });

    it("shows the read-only details straight from the gift", () => {
      openLikeTheParent();
      const dialog = within(screen.getByRole("dialog"));
      expect(dialog.getByText("Lego set")).toBeTruthy();
      expect(dialog.getByText("The big one")).toBeTruthy();
      expect(dialog.getByText("$40")).toBeTruthy();
      expect(dialog.getByText("Idea")).toBeTruthy();
      expect(dialog.getByRole("link", { name: "View link" }).getAttribute("href")).toBe("https://example.com/lego");
    });
  });

  describe("status", () => {
    const statuses = [{ id: 1, name: "Idea" }, { id: 2, name: "Purchased" }] as GiftStatus[];
    const withStatus = { ...gift, gift_status_id: 1 } as Gift;

    function renderWithStatuses() {
      const onGiftUpdated = vi.fn();
      render(
        <SharedGiftEditDialog
          gift={withStatus}
          people={people}
          statuses={statuses}
          open
          onOpenChange={vi.fn()}
          onGiftUpdated={onGiftUpdated}
          onPersonCreated={vi.fn()}
        />
      );
      return { onGiftUpdated, select: screen.getByLabelText("Status") as HTMLSelectElement };
    }

    beforeEach(() => {
      vi.mocked(giftsService.update).mockReset();
      vi.mocked(toast.error).mockReset();
    });

    it("is read-only when the dialog isn't given the list's statuses", () => {
      renderDialog();
      expect(screen.queryByLabelText("Status")).toBeNull();
      expect(within(screen.getByRole("dialog")).getByText("Idea")).toBeTruthy();
    });

    it("saves a new status and hands back the updated gift", async () => {
      const updated = { ...withStatus, gift_status_id: 2 } as Gift;
      vi.mocked(giftsService.update).mockResolvedValue(updated);
      const { onGiftUpdated, select } = renderWithStatuses();

      fireEvent.change(select, { target: { value: "2" } });

      await waitFor(() => expect(giftsService.update).toHaveBeenCalledWith(1, { gift_status_id: 2 }));
      await waitFor(() => expect(onGiftUpdated).toHaveBeenCalledWith(updated));
      expect(select.value).toBe("2");
    });

    it("goes back to the saved status when the save fails", async () => {
      vi.mocked(giftsService.update).mockRejectedValue(new Error("offline"));
      const { onGiftUpdated, select } = renderWithStatuses();

      fireEvent.change(select, { target: { value: "2" } });

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update status"));
      await waitFor(() => expect(select.value).toBe("1"));
      expect(onGiftUpdated).not.toHaveBeenCalled();
    });
  });
});
