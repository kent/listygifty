import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LocationCell } from "./LocationCell";

function renderCell(props: Partial<React.ComponentProps<typeof LocationCell>> = {}) {
  const onChange = vi.fn();
  const onEditingChange = vi.fn();
  const view = render(
    <LocationCell value={null} onChange={onChange} giftLabel="Lego set" editing={false} onEditingChange={onEditingChange} {...props} />
  );
  return { ...view, onChange, onEditingChange };
}

describe("LocationCell", () => {
  it("renders nothing for a gift with no location", () => {
    const { container } = renderCell();
    expect(container.firstChild).toBeNull();
  });

  it("shows a set location as a small line and opens the editor on click", () => {
    const { onEditingChange } = renderCell({ value: "basement closet, top shelf" });
    const line = screen.getByRole("button", { name: "Location of Lego set: basement closet, top shelf. Edit" });
    expect(line.textContent).toBe("basement closet, top shelf");
    fireEvent.click(line);
    expect(onEditingChange).toHaveBeenCalledWith(true);
  });

  it("saves a trimmed edit on Enter", () => {
    const { onChange, onEditingChange } = renderCell({ editing: true });
    const input = screen.getByRole("textbox", { name: "Location of Lego set" });
    expect(input.getAttribute("maxlength")).toBe("255");
    fireEvent.change(input, { target: { value: "  garage  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("garage");
    expect(onEditingChange).toHaveBeenCalledWith(false);
  });

  it("clears the location when the field is emptied", () => {
    const { onChange } = renderCell({ editing: true, value: "garage" });
    const input = screen.getByRole("textbox", { name: "Location of Lego set" });
    fireEvent.change(input, { target: { value: "  " } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("does not save an unchanged value, and Escape discards the draft", () => {
    const unchanged = renderCell({ editing: true, value: "garage" });
    fireEvent.blur(screen.getByRole("textbox", { name: "Location of Lego set" }));
    expect(unchanged.onChange).not.toHaveBeenCalled();
    unchanged.unmount();

    const escaped = renderCell({ editing: true, value: "garage" });
    const input = screen.getByRole("textbox", { name: "Location of Lego set" });
    fireEvent.change(input, { target: { value: "attic" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(escaped.onChange).not.toHaveBeenCalled();
    expect(escaped.onEditingChange).toHaveBeenCalledWith(false);
  });
});
