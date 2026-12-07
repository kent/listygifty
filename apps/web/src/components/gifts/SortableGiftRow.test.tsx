import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import type { Address, Gift, GiftStatus } from "@niftygifty/types";
import { SortableGiftRow } from "./SortableGiftRow";

vi.mock("@/services", () => ({ peopleService: { create: vi.fn() } }));
vi.mock("@/lib/analytics", () => ({ captureWebEvent: vi.fn() }));

const gift = {
  id: 1,
  name: "Lego set",
  link: null,
  cost: "24.50",
  is_mine: true,
  holiday_id: 5,
  gift_status_id: 1,
  gift_status: { id: 1, name: "Idea" },
  recipients: [],
  givers: [],
  gift_recipients: [],
  created_at: "2026-01-01T00:00:00Z",
} as unknown as Gift;

function renderRow(
  overrides: Partial<Gift> = {},
  rowProps: { showAddresses?: boolean; addresses?: Address[]; onUpdateGift?: React.ComponentProps<typeof SortableGiftRow>["onUpdateGift"] } = {}
) {
  render(
    <DndContext>
      <SortableContext items={[1]}>
        <table><tbody>
          <SortableGiftRow
            gift={{ ...gift, ...overrides }}
            people={[]}
            statuses={[{ id: 1, name: "Idea" }] as GiftStatus[]}
            addresses={rowProps.addresses ?? []}
            showAddresses={rowProps.showAddresses ?? false}
            deletingId={null}
            onUpdateGift={rowProps.onUpdateGift ?? vi.fn()}
            onUpdateRecipients={vi.fn()}
            onUpdateGivers={vi.fn()}
            onUpdateRecipientAddress={vi.fn()}
            onInsertGift={vi.fn()}
            onRequestDelete={vi.fn()}
            onPersonCreated={vi.fn()}
          />
        </tbody></table>
      </SortableContext>
    </DndContext>
  );
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

describe("gift row photo", () => {
  it("shows a thumbnail beside the name when the gift has a photo", () => {
    const photoUrl = "https://api.example.com/rails/active_storage/blobs/proxy/abc/lego.jpg";
    renderRow({ photo_url: photoUrl });
    expect(document.querySelector("img")?.getAttribute("src")).toBe(photoUrl);
    expect(screen.getByText("Lego set")).toBeTruthy();
  });

  it("shows no image when the gift has no photo", () => {
    renderRow();
    expect(document.querySelector("img")).toBeNull();
  });
});

describe("gift row controls", () => {
  it("names the row menu after the gift", () => {
    renderRow();
    expect(screen.getByRole("button", { name: "Actions for Lego set" })).toBeTruthy();
  });

  it("keeps the row menu visible on keyboard focus, while open, and without hover", () => {
    renderRow();
    const menu = screen.getByRole("button", { name: "Actions for Lego set" });
    expect(menu.className).toContain("focus-visible:opacity-100");
    expect(menu.className).toContain("data-[state=open]:opacity-100");
    expect(menu.className).toContain("[@media(hover:none)]:opacity-100");
  });

  it("names the drag handle after the gift and keeps it keyboard reachable", () => {
    renderRow();
    const handle = screen.getByRole("button", { name: "Reorder Lego set" });
    expect(handle.getAttribute("tabindex")).toBe("0");
    expect(handle.getAttribute("aria-describedby")).toBeTruthy();
  });

  it("gives the drag handle a visible focus state and shows it without hover", () => {
    renderRow();
    const handle = screen.getByRole("button", { name: "Reorder Lego set" });
    expect(handle.className).toContain("focus-visible:ring-2");
    expect(handle.className).toContain("focus-visible:ring-ring");
    expect(handle.className).toContain("[@media(hover:none)]:opacity-100");
  });

  it("names the recipient and giver pickers after the gift", () => {
    renderRow();
    expect(screen.getByRole("combobox", { name: "To: recipients of Lego set" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "From: givers of Lego set" })).toBeTruthy();
  });

  it("names the status and cost controls after the gift", () => {
    renderRow();
    expect(screen.getByRole("combobox", { name: "Status of Lego set" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit cost of Lego set: $24.50" })).toBeTruthy();
  });

  it("names the shipping address controls after the counts and recipients", () => {
    const recipient = { id: 3, shipping_address_id: null, person: { id: 7, name: "Alex" } };
    const address = { id: 9, label: "Home", formatted_address_single_line: "1 Main St" };
    renderRow({ gift_recipients: [recipient] } as unknown as Partial<Gift>, {
      showAddresses: true,
      addresses: [address] as unknown as Address[],
    });
    const trigger = screen.getByRole("button", { name: "Shipping addresses: 0 of 1 set" });
    fireEvent.click(trigger);
    expect(screen.getByRole("combobox", { name: "Shipping address for Alex" })).toBeTruthy();
  });

  it("doesn't shadow the Gift name and Cost fields of the add gift dialog", () => {
    // Playwright's getByLabel is a loose match that also reads aria-label, and it
    // sees rows behind a modal. A second match fails the audit's add gift journey.
    renderRow();
    expect(screen.queryAllByLabelText(/gift name/i)).toEqual([]);
    expect(screen.queryAllByLabelText(/cost/i)).toEqual([]);
  });

  it("still names the controls of a gift with no name yet", () => {
    renderRow({ name: "" });
    expect(screen.getByRole("button", { name: "Actions for untitled gift" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reorder untitled gift" })).toBeTruthy();
  });
});

describe("gift row location", () => {
  it("adds nothing to a gift without a location", () => {
    renderRow();
    expect(screen.queryByText(/closet/)).toBeNull();
    expect(screen.queryByRole("textbox", { name: /Location of/ })).toBeNull();
  });

  it("shows a set location under the name and saves an edit", () => {
    const onUpdateGift = vi.fn();
    renderRow({ location: "basement closet, top shelf" }, { onUpdateGift });
    fireEvent.click(screen.getByRole("button", { name: /^Location of Lego set: basement closet, top shelf/ }));
    const input = screen.getByRole("textbox", { name: "Location of Lego set" });
    fireEvent.change(input, { target: { value: "attic" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onUpdateGift).toHaveBeenCalledWith(1, { location: "attic" });
  });

  it("clears a location by emptying the field", () => {
    const onUpdateGift = vi.fn();
    renderRow({ location: "garage" }, { onUpdateGift });
    fireEvent.click(screen.getByRole("button", { name: /^Location of Lego set: garage/ }));
    const input = screen.getByRole("textbox", { name: "Location of Lego set" });
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(onUpdateGift).toHaveBeenCalledWith(1, { location: "" });
  });
});
