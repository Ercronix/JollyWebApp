import {describe, expect, it} from "vitest";
import {Y_LABEL_GAP, yAxisPadding} from "./yAxisPadding";

describe("yAxisPadding", () => {
    it("keeps the minimum when the labels are short", () => {
        expect(yAxisPadding(["0", "50", "100"], 18, 50)).toBe(50);
    });

    // Regression: issue #92 four-digit scores were cut off on phones, where 50 units left of
    // the axis can't hold "1000" in an 18 unit font plus the gap to the axis
    it("grows to fit four-digit and negative labels", () => {
        const padding = yAxisPadding(["-400", "0", "1000", "1200"], 18, 50);

        expect(padding).toBeGreaterThan(50);
        expect(padding - Y_LABEL_GAP).toBeGreaterThanOrEqual(4 * 18 * 0.6);
    });

    it("grows with the longest label", () => {
        expect(yAxisPadding(["-1000"], 18, 50)).toBeGreaterThan(yAxisPadding(["1000"], 18, 50));
    });
});
