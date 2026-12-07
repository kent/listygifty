import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Gift, GiftStatus } from "@niftygifty/types";
import { darkOnlyClasses } from "@/test/dark-only";
import { MobileGiftCard } from "./MobileGiftCard";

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
  gift_status: { id: 1, name: "Idea", color: null },
  recipients: [],
  givers: [],
} as unknown as Gift;

function renderCard(overrides: Partial<Gift> = {}) {
  return render(
    <MobileGiftCard
      gift={{ ...gift, ...overrides }}
      people={[]}
      statuses={[{ id: 1, name: "Idea" }] as GiftStatus[]}
      isDeleting={false}
      onUpdateGift={vi.fn()}
      onUpdateRecipients={vi.fn()}
      onUpdateGivers={vi.fn()}
      onRequestDelete={vi.fn()}
      onPersonCreated={vi.fn()}
    />
  );
}

function expand() {
  fireEvent.click(screen.getByRole("button", { name: /^Lego set/ }));
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

describe("mobile gift card in the light theme", () => {
  const shared = { is_mine: false, link: "https://example.com/lego" };

  it("uses no dark-only colours when collapsed", () => {
    const { container } = renderCard(shared);
    expect(darkOnlyClasses(container)).toEqual([]);
  });

  it("uses no dark-only colours when expanded", () => {
    const { container } = renderCard(shared);
    fireEvent.click(screen.getByRole("button", { name: /^Lego set/ }));
    expect(darkOnlyClasses(container)).toEqual([]);
  });
});

describe("mobile gift card photo", () => {
  const photoUrl = "https://api.example.com/rails/active_storage/blobs/proxy/abc/lego.jpg";

  it("shows the gift's photo without changing the card button's name", () => {
    const { container } = renderCard({ photo_url: photoUrl });
    expect(container.querySelector("img")?.getAttribute("src")).toBe(photoUrl);
    expect(screen.getByRole("button", { name: /^Lego set/ })).toBeTruthy();
  });

  it("shows no image when the gift has no photo", () => {
    const { container } = renderCard();
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("mobile gift card labels", () => {
  it("connects every visible label to its control", () => {
    renderCard();
    expand();
    for (const label of ["Name", "To", "From", "Status"]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
  });

  it("keeps Cost as a caption, so the cost button keeps its fuller name", () => {
    renderCard();
    expand();
    expect(screen.getByText("Cost").tagName).toBe("SPAN");
    expect(screen.getByRole("button", { name: /^Edit cost of Lego set: \$24\.50$/ })).toBeTruthy();
  });

  it("gives each card its own ids so two cards don't collide", () => {
    renderCard();
    expand();
    expect(screen.getByLabelText("Status").id).toContain("1");
  });

  it("reports whether the card is expanded", () => {
    renderCard();
    const toggle = screen.getByRole("button", { name: /^Lego set/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("mobile gift card control names", () => {
  it("names every edit control after the gift", () => {
    renderCard();
    expand();
    expect(screen.getByRole("button", { name: "Rename gift: Lego set" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "To: recipients of Lego set" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "From: givers of Lego set" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Status of Lego set" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit cost of Lego set: $24.50" })).toBeTruthy();
  });
});

describe("mobile gift card location", () => {
  it("shows nothing about location when none is set", () => {
    renderCard();
    expect(screen.queryByText(/closet/)).toBeNull();
    expand();
    expect((screen.getByLabelText("Location of Lego set") as HTMLElement).textContent).toBe("Where it's stored or hidden...");
  });

  it("shows a set location on the collapsed card", () => {
    renderCard({ location: "basement closet, top shelf" });
    expect(screen.getByText("basement closet, top shelf")).toBeTruthy();
  });

  function editLocation(next: string) {
    const onUpdateGift = vi.fn();
    render(
      <MobileGiftCard
        gift={{ ...gift, location: "garage" }}
        people={[]}
        statuses={[{ id: 1, name: "Idea" }] as GiftStatus[]}
        isDeleting={false}
        onUpdateGift={onUpdateGift}
        onUpdateRecipients={vi.fn()}
        onUpdateGivers={vi.fn()}
        onRequestDelete={vi.fn()}
        onPersonCreated={vi.fn()}
      />
    );
    expand();
    fireEvent.click(screen.getByLabelText("Location of Lego set: garage"));
    const input = screen.getByLabelText("Location of Lego set");
    fireEvent.change(input, { target: { value: next } });
    fireEvent.blur(input);
    return onUpdateGift;
  }

  it("saves an edited location trimmed", () => {
    expect(editLocation("  attic ")).toHaveBeenCalledWith(1, { location: "attic" });
  });

  it("clears the location when the field is emptied", () => {
    expect(editLocation("")).toHaveBeenCalledWith(1, { location: "" });
  });
});
