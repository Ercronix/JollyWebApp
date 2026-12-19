import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import {ScoreInput} from "./ScoreInput";

const props = {
    tempScore: "35", isPending: false, roundNumber: 3,
    onScoreInput: vi.fn(), onCalculatorOpen: vi.fn(), onSubmit: vi.fn(),
};

describe("ScoreInput", () => {
    it("uses the numeric keyboard and labels the input", () => {
        render(<ScoreInput {...props}/>);

        expect(screen.getByLabelText("Your score, round 3").getAttribute("inputmode")).toBe("numeric");
    });

    it("flips the sign with the ± button", () => {
        const onScoreInput = vi.fn();
        render(<ScoreInput {...props} onScoreInput={onScoreInput}/>);

        fireEvent.click(screen.getByRole("button", {name: "Toggle minus"}));

        expect(onScoreInput).toHaveBeenCalledWith("-35");
    });

    // Regression: issue #86 "Minus/Plus Button redesign" - pressing ± took the focus from
    // the score field, closing the mobile keyboard
    it("keeps the focus in the score field when toggling the sign", () => {
        render(<ScoreInput {...props} tempScore=""/>);
        const input = screen.getByLabelText("Your score, round 3");
        const toggle = screen.getByRole("button", {name: "Toggle minus"});
        input.focus();

        expect(fireEvent.mouseDown(toggle)).toBe(false);
        fireEvent.click(toggle);

        expect(document.activeElement).toBe(input);
    });

    it("cleans up a minus typed directly in the score field", () => {
        const onScoreInput = vi.fn();
        render(<ScoreInput {...props} onScoreInput={onScoreInput}/>);

        fireEvent.change(screen.getByLabelText("Your score, round 3"), {target: {value: "35-"}});

        expect(onScoreInput).toHaveBeenCalledWith("-35");
    });
});
