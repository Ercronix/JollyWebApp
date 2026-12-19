import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import {SignToggleButton} from ".";

const renderWithInput = (value: string, onToggle = vi.fn()) => render(
    <>
        <input id="score" aria-label="Score" defaultValue={value}/>
        <SignToggleButton value={value} inputId="score" onToggle={onToggle}/>
    </>
);

// Regression: issue #86 "Minus/Plus Button redesign" - pressing ± closed the input
// (it took the focus, so the mobile keyboard went away) while entering a score
describe("SignToggleButton", () => {
    it("toggles the minus on and off", () => {
        const onToggle = vi.fn();
        const {rerender} = renderWithInput("40", onToggle);
        fireEvent.click(screen.getByRole("button", {name: "Toggle minus"}));
        expect(onToggle).toHaveBeenLastCalledWith("-40");

        rerender(<><input id="score" aria-label="Score"/><SignToggleButton value="-40" inputId="score" onToggle={onToggle}/></>);
        fireEvent.click(screen.getByRole("button", {name: "Toggle minus"}));
        expect(onToggle).toHaveBeenLastCalledWith("40");
    });

    it("sets a pending minus on an empty input", () => {
        const onToggle = vi.fn();
        renderWithInput("", onToggle);
        fireEvent.click(screen.getByRole("button", {name: "Toggle minus"}));
        expect(onToggle).toHaveBeenCalledWith("-");
    });

    it("shows whether the minus is set", () => {
        renderWithInput("-40");
        expect(screen.getByRole("button", {name: "Toggle minus"}).getAttribute("aria-pressed")).toBe("true");
    });

    it("does not take the focus from the input", () => {
        renderWithInput("40");
        const input = screen.getByLabelText("Score");
        input.focus();
        const button = screen.getByRole("button", {name: "Toggle minus"});

        // fireEvent returns false when the default (moving the focus) was prevented
        expect(fireEvent.mouseDown(button)).toBe(false);
    });

    it("puts the focus in the input, so digits can be typed right after", () => {
        renderWithInput("");
        const button = screen.getByRole("button", {name: "Toggle minus"});
        button.focus();
        fireEvent.click(button);
        expect(document.activeElement).toBe(screen.getByLabelText("Score"));
    });
});
