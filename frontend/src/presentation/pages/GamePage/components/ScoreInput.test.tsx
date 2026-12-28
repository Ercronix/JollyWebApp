import {afterEach, describe, expect, it, vi} from "vitest";
import {useState} from "react";
import {fireEvent, render, screen} from "@testing-library/react";
import {ScoreInput} from "./ScoreInput";

const props = {
    tempScore: "35", isPending: false, roundNumber: 3,
    onScoreInput: vi.fn(), onCalculatorOpen: vi.fn(), onSubmit: vi.fn(),
};

describe("ScoreInput", () => {
    afterEach(() => vi.restoreAllMocks());

    it("uses the numeric keyboard and labels the input", () => {
        render(<ScoreInput {...props}/>);

        expect(screen.getByLabelText("Your score, round 3").getAttribute("inputmode")).toBe("numeric");
    });

    it("flips the sign each time a minus is typed", () => {
        const Controlled = () => {
            const [score, setScore] = useState("35");
            return <ScoreInput {...props} tempScore={score} onScoreInput={setScore}/>;
        };
        render(<Controlled/>);
        const input = screen.getByLabelText("Your score, round 3") as HTMLInputElement;

        fireEvent.change(input, {target: {value: "35-"}});
        expect(input.value).toBe("-35");

        fireEvent.change(input, {target: {value: "-35-"}});
        expect(input.value).toBe("35");
    });

    it("has no ± button where the keyboard has a minus key", () => {
        render(<ScoreInput {...props}/>);

        expect(screen.queryByRole("button", {name: "Toggle minus"})).toBeNull();
    });

    // The iPhone's number pad has no minus key
    it("flips the sign with a ± button on iPhones", () => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
        const onScoreInput = vi.fn();
        render(<ScoreInput {...props} onScoreInput={onScoreInput}/>);

        fireEvent.click(screen.getByRole("button", {name: "Toggle minus"}));

        expect(onScoreInput).toHaveBeenCalledWith("-35");
    });
});
