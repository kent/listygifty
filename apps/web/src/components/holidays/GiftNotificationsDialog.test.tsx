import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Holiday } from "@niftygifty/types";
import { GiftNotificationsDialog } from "./GiftNotificationsDialog";

const mocks = vi.hoisted(() => ({ updateNotifications: vi.fn(), updateDailyStatusEmail: vi.fn(), toastError: vi.fn() }));

vi.mock("@/services", () => ({
  holidaysService: {
    updateNotifications: mocks.updateNotifications,
    updateDailyStatusEmail: mocks.updateDailyStatusEmail,
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: mocks.toastError } }));

const holiday = {
  id: 3,
  name: "Christmas",
  date: "2026-12-25",
  gift_notifications: "daily",
  daily_status_email: false,
  collaborator_count: 2,
} as Holiday;

function openDialog(onUpdated = vi.fn(), list: Holiday = holiday) {
  render(<GiftNotificationsDialog holiday={list} onUpdated={onUpdated} />);
  fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
  return onUpdated;
}

beforeEach(() => {
  mocks.updateNotifications.mockReset();
  mocks.updateDailyStatusEmail.mockReset();
  mocks.toastError.mockReset();
});

describe("new gift emails setting", () => {
  it("shows your current choice", () => {
    openDialog(vi.fn(), { ...holiday, gift_notifications: "daily" });
    expect(screen.getByRole("radio", { name: /Daily digest/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("saves a new choice and hands back the updated list", async () => {
    const updated = { ...holiday, gift_notifications: "off" } as Holiday;
    mocks.updateNotifications.mockResolvedValue(updated);
    const onUpdated = openDialog();

    fireEvent.click(screen.getByRole("radio", { name: /Off/ }));

    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated));
    expect(mocks.updateNotifications).toHaveBeenCalledWith(3, "off");
  });

  it("does nothing when you pick the choice you already have", () => {
    openDialog();
    fireEvent.click(screen.getByRole("radio", { name: /Daily digest/ }));
    expect(mocks.updateNotifications).not.toHaveBeenCalled();
  });

  it("says so when saving fails", async () => {
    mocks.updateNotifications.mockRejectedValue(new Error("Network down"));
    const onUpdated = openDialog();

    fireEvent.click(screen.getByRole("radio", { name: /Off/ }));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(onUpdated).not.toHaveBeenCalled();
  });
});

describe("daily status email setting", () => {
  it("is off until you turn it on, and stays open so you can see it took", async () => {
    const updated = { ...holiday, daily_status_email: true } as Holiday;
    mocks.updateDailyStatusEmail.mockResolvedValue(updated);
    const onUpdated = openDialog();
    const toggle = screen.getByRole("switch", { name: /Daily status email/ });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/last 20 days/)).toBeTruthy();

    fireEvent.click(toggle);

    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated));
    expect(mocks.updateDailyStatusEmail).toHaveBeenCalledWith(3, true);
    expect(screen.getByRole("switch", { name: /Daily status email/ })).toBeTruthy();
  });

  it("turns off again", async () => {
    mocks.updateDailyStatusEmail.mockResolvedValue({ ...holiday, daily_status_email: false });
    openDialog(vi.fn(), { ...holiday, daily_status_email: true });
    const toggle = screen.getByRole("switch", { name: /Daily status email/ });
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(toggle);

    await waitFor(() => expect(mocks.updateDailyStatusEmail).toHaveBeenCalledWith(3, false));
  });

  it("is the only setting on a list you haven't shared", () => {
    openDialog(vi.fn(), { ...holiday, date: null, collaborator_count: 1 });

    expect(screen.getByRole("switch", { name: /Daily status email/ })).toBeTruthy();
    expect(screen.queryByText(/last 20 days/)).toBeNull();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });
});
