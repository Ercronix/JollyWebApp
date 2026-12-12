import {describe, expect, it} from "vitest";
import {Route} from "./Game";

// Regression: issue #88: the game page dropped the access code from its search params, so a private
// lobby's code was never shown in the game and players had no way back into it after leaving the page
describe("Game route search params", () => {
    it("keeps the access code of a private lobby", () => {
        const validate = Route.options.validateSearch as (search: Record<string, unknown>) => unknown;

        expect(validate({gameId: "g1", lobbyName: "Family", lobbyId: "l1", accessCode: "ABC234"}))
            .toEqual({gameId: "g1", lobbyName: "Family", lobbyId: "l1", accessCode: "ABC234"});
    });
});
