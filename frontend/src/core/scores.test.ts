import {describe, expect, it} from "vitest";
import {isScoreInput, parseScore, toggleSign, validateRaisedWinCondition, validateScore, validateWinCondition} from "./scores";

describe("isScoreInput", () => {
    it.each(["", "-", "5", "-25", "120"])("allows %j while typing", (value) => {
        expect(isScoreInput(value)).toBe(true);
    });

    it.each(["a", "1.5", "--5", "5-", " 5", "1e3"])("blocks %j", (value) => {
        expect(isScoreInput(value)).toBe(false);
    });
});

describe("parseScore", () => {
    it("parses whole numbers", () => {
        expect(parseScore("-25")).toBe(-25);
    });

    it.each(["", "-", "abc"])("returns NaN for %j", (value) => {
        expect(parseScore(value)).toBeNaN();
    });
});

describe("validateScore", () => {
    it.each([0, 5, -5, 100000, -100000])("accepts %j", (score) => {
        expect(validateScore(score)).toBeNull();
    });

    it("rejects scores not divisible by 5", () => {
        expect(validateScore(7)).toBe("Score must be divisible by 5");
    });

    it("rejects non-numbers", () => {
        expect(validateScore(NaN)).toBe("Please enter a valid number");
    });

    // The backend rejects anything beyond ±100000
    it("rejects scores beyond the server limit", () => {
        expect(validateScore(100005)).toBe("Score must be between -100000 and 100000");
    });
});

describe("validateWinCondition", () => {
    it.each([100, 1000, 10000])("accepts %j", (value) => {
        expect(validateWinCondition(value)).toBeNull();
    });

    it.each([NaN, 99, 10001, 150.5])("rejects %j", (value) => {
        expect(validateWinCondition(value)).toBe("Win condition must be a whole number between 100 and 10000");
    });
});

// Issue #89: a won game continues when the win condition is raised beyond the top score
describe("validateRaisedWinCondition", () => {
    it("accepts a value above the top score", () => {
        expect(validateRaisedWinCondition(1050, 1045)).toBeNull();
    });

    it.each([1045, 1000])("rejects %j, which the winner has already reached", (value) => {
        expect(validateRaisedWinCondition(value, 1045)).toBe("Win condition must be above the top score of 1045 to continue the game");
    });

    it("applies the usual win condition rules first", () => {
        expect(validateRaisedWinCondition(10001, 1045)).toBe("Win condition must be a whole number between 100 and 10000");
    });
});

// Mobile number keyboards have no minus key, so score inputs get a ± button
describe("toggleSign", () => {
    it.each([["35", "-35"], ["-35", "35"], ["", "-"], ["-", ""]])("turns %j into %j", (value, expected) => {
        expect(toggleSign(value)).toBe(expected);
    });
});
