import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import {Switch} from "./index";

describe("Switch", () => {
    it("tells whether it is on", () => {
        const {rerender} = render(<Switch label="Ranking" checked={false} onChange={vi.fn()}/>);
        expect(screen.getByRole("switch", {name: "Ranking"}).getAttribute("aria-checked")).toBe("false");

        rerender(<Switch label="Ranking" checked onChange={vi.fn()}/>);
        expect(screen.getByRole("switch", {name: "Ranking"}).getAttribute("aria-checked")).toBe("true");
    });

    it("shows an icon instead of the label, which stays its accessible name", () => {
        render(<Switch label="Ranking" icon={<svg data-testid="icon"/>} checked={false} onChange={vi.fn()}/>);

        expect(screen.getByRole("switch", {name: "Ranking"})).toBeTruthy();
        expect(screen.getByTestId("icon")).toBeTruthy();
        expect(screen.queryByText("Ranking")).toBeNull();
    });

    it("asks for the opposite state when clicked", () => {
        const onChange = vi.fn();
        const {rerender} = render(<Switch label="Ranking" checked={false} onChange={onChange}/>);
        fireEvent.click(screen.getByRole("switch"));

        rerender(<Switch label="Ranking" checked onChange={onChange}/>);
        fireEvent.click(screen.getByRole("switch"));

        expect(onChange.mock.calls).toEqual([[true], [false]]);
    });
});
