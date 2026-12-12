import {describe, expect, it, vi} from "vitest";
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
    it("renders nothing while admin mode is off", () => {
        const {container} = renderPanel(false);
        expect(container.innerHTML).toBe("");
    });

    it("shows the admin controls without a toggle when admin mode is on", () => {
        renderPanel(true);
        screen.getByText("Admin Controls");
        expect(screen.queryByRole("button", {name: /admin mode/i})).toBeNull();
    });

    // Regression: issue #86 "Minus/Plus Button redesign" - pressing ± closed the score
    // field, so the admin had to type the points first and toggle the sign afterwards
    it("keeps the score field open and focused when toggling the sign", () => {
        renderPanel(true);
        const input = screen.getByLabelText("Score for Bob") as HTMLInputElement;
        const toggle = screen.getByRole("button", {name: "Toggle minus"});
        input.focus();

        expect(fireEvent.mouseDown(toggle)).toBe(false);
        fireEvent.click(toggle);
        expect(input.value).toBe("-");
        expect(document.activeElement).toBe(input);

        fireEvent.change(input, {target: {value: "-40"}});
        fireEvent.click(toggle);
        expect(input.value).toBe("40");
        fireEvent.click(toggle);
        expect(input.value).toBe("-40");
        expect(document.activeElement).toBe(input);
    });

    it("accepts a minus typed directly in the score field", () => {
        renderPanel(true);
        const input = screen.getByLabelText("Score for Bob") as HTMLInputElement;

        fireEvent.change(input, {target: {value: "40-"}});
        expect(input.value).toBe("-40");
        fireEvent.change(input, {target: {value: "--40"}});
        expect(input.value).toBe("-40");
    });
});
