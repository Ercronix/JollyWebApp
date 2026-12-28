import {afterEach, describe, expect, it, vi} from "vitest";
import {isIPhone} from "./device";

describe("isIPhone", () => {
    afterEach(() => vi.restoreAllMocks());

    it.each([
        ["Safari on iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", true],
        ["Chrome on iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1", true],
        ["Chrome on Android", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", false],
        ["Safari on Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", false],
    ])("%s", (_name, userAgent, expected) => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);

        expect(isIPhone()).toBe(expected);
    });
});
