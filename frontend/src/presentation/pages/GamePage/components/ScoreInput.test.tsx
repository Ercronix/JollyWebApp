import {describe, expect, it, vi} from "vitest";
import {render, screen} from "@testing-library/react";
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

    it("has no ± sign toggle button", () => {
        render(<ScoreInput {...props}/>);

        expect(screen.queryByRole("button", {name: "Toggle minus"})).toBeNull();
    });
});
