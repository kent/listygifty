import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { buildGiftPersonChips, type Gift } from "@niftygifty/types";
import { PersonFilterChips } from "@/components/PersonFilterChips";

const ann = { id: 1, name: "Ann Lee" };
const bob = { id: 2, name: "Bob" };
const gift = (id: number, recipients: { id: number; name: string }[]) =>
  ({ id, cost: null, recipients }) as unknown as Gift;
const gifts = [gift(1, [bob]), gift(2, [bob]), gift(3, [ann]), gift(4, [])];

function renderChips(selected: Parameters<typeof PersonFilterChips>[0]["selected"] = null) {
  const onSelect = jest.fn();
  const view = render(
    <PersonFilterChips chips={buildGiftPersonChips(gifts)} totalCount={gifts.length} selected={selected} onSelect={onSelect} />
  );
  return { onSelect, ...view };
}

describe("PersonFilterChips", () => {
  it("lists All first, then people most gifts first, then No one yet", () => {
    renderChips();
    const labels = screen.getAllByRole("button").map((button) => button.props.accessibilityLabel);
    expect(labels).toEqual(["All, 4 gifts", "Bob, 2 gifts", "Ann Lee, 1 gift", "No one yet, 1 gift"]);
  });

  it("filters to a person on tap", () => {
    const { onSelect } = renderChips();
    fireEvent.press(screen.getByLabelText("Bob, 2 gifts"));
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it("clears the filter when the selected chip is tapped again", () => {
    const { onSelect } = renderChips(2);
    fireEvent.press(screen.getByLabelText("Bob, 2 gifts"));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("clears the filter from the All chip", () => {
    const { onSelect } = renderChips(2);
    fireEvent.press(screen.getByLabelText("All, 4 gifts"));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("filters to gifts with no one yet", () => {
    const { onSelect } = renderChips();
    fireEvent.press(screen.getByLabelText("No one yet, 1 gift"));
    expect(onSelect).toHaveBeenCalledWith("none");
  });

  it("marks only the selected chip as selected", () => {
    renderChips("none");
    const selected = screen
      .getAllByRole("button")
      .filter((button) => button.props.accessibilityState?.selected)
      .map((button) => button.props.accessibilityLabel);
    expect(selected).toEqual(["No one yet, 1 gift"]);
  });

  it("keeps every touch target at least 44pt", () => {
    renderChips();
    screen.getAllByRole("button").forEach((button) => {
      expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(44);
    });
  });
});
