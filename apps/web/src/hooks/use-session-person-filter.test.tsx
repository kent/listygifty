import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSessionPersonFilter } from "./use-session-person-filter";

beforeEach(() => window.sessionStorage.clear());

describe("useSessionPersonFilter", () => {
  it("remembers the choice per list and restores it on return", () => {
    const first = renderHook(({ id }) => useSessionPersonFilter(id), { initialProps: { id: 1 } });
    act(() => first.result.current[1](7));
    first.rerender({ id: 2 });
    expect(first.result.current[0]).toBeNull();
    act(() => first.result.current[1]("none"));
    first.rerender({ id: 1 });
    expect(first.result.current[0]).toBe(7);
    first.rerender({ id: 2 });
    expect(first.result.current[0]).toBe("none");
  });

  it("forgets the choice once it is cleared", () => {
    const { result, unmount } = renderHook(() => useSessionPersonFilter(1));
    act(() => result.current[1](7));
    act(() => result.current[1](null));
    unmount();
    expect(renderHook(() => useSessionPersonFilter(1)).result.current[0]).toBeNull();
  });

  it("still works when the browser blocks session storage", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    const { result } = renderHook(() => useSessionPersonFilter(9));
    act(() => result.current[1](4));
    expect(result.current[0]).toBe(4);
    act(() => result.current[1](null));
    vi.restoreAllMocks();
  });

  it("ignores a damaged saved value", () => {
    window.sessionStorage.setItem("gift-person-filter:1", "abc");
    expect(renderHook(() => useSessionPersonFilter(1)).result.current[0]).toBeNull();
  });
});
