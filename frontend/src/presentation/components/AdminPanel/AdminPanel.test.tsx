import {afterEach, describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import {AdminPanel} from "./index";
import {ToastContext} from "@/presentation/components/Toast/useToast";
import type {Player} from "@/types";

const player: Player = {
    name: "Bob", userId: "bob", totalScore: 30, currentRoundScore: 0, hasSubmitted: false,
    pointsHistory: [10, 20], createdAt: "2026-01-01",
};

const props = {
    players: [player], onAddPlayer: vi.fn(), onRemovePlayer: vi.fn(), onSubmitScoreForPlayer: vi.fn(),
    currentRound: 3, isFinished: false,
};

const renderPanel = (isAdminMode: boolean) => render(
    <ToastContext.Provider value={{error: vi.fn(), success: vi.fn()}}>
        <AdminPanel {...props} isAdminMode={isAdminMode}/>
    </ToastContext.Provider>
);

// Admin mode is switched on in the game settings, so the panel has no toggle of its own
describe("AdminPanel", () => {
    afterEach(() => vi.restoreAllMocks());

    it("renders nothing while admin mode is off", () => {
        const {container} = renderPanel(false);
        expect(container.innerHTML).toBe("");
    });

    it("shows the admin controls without a toggle when admin mode is on", () => {
        renderPanel(true);
        screen.getByText("Admin Controls");
        expect(screen.queryByRole("button", {name: /admin mode/i})).toBeNull();
    });

    it("flips a player's score each time a minus is typed, without a ± button", () => {
        renderPanel(true);
        const input = screen.getByLabelText("Score for Bob") as HTMLInputElement;

        fireEvent.change(input, {target: {value: "35-"}});
        expect(input.value).toBe("-35");
        fireEvent.change(input, {target: {value: "-35."}});
        expect(input.value).toBe("35");
        expect(screen.queryByRole("button", {name: "Toggle minus"})).toBeNull();
    });

    // The iPhone's number pad has no minus key
    it("keeps the ± button on iPhones", () => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
        renderPanel(true);
        const input = screen.getByLabelText("Score for Bob") as HTMLInputElement;

        fireEvent.change(input, {target: {value: "35"}});
        fireEvent.click(screen.getByRole("button", {name: "Toggle minus"}));

        expect(input.value).toBe("-35");
    });
});
