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
    onCorrectScoreForPlayer: vi.fn(), currentRound: 3, isFinished: false,
};

const toast = {error: vi.fn(), success: vi.fn()};

const renderPanel = (isAdminMode: boolean, overrides: Partial<typeof props> = {}) => render(
    <ToastContext.Provider value={toast}>
        <AdminPanel {...props} {...overrides} isAdminMode={isAdminMode}/>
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
});

// Issue #90 "Admin Mode verbesserung": a mistyped score could only be fixed once the whole
// round was in, so the admin must be able to edit a submitted current-round score right away
describe("AdminPanel current-round corrections (issue #90)", () => {
    const submitted: Player = {...player, hasSubmitted: true, currentRoundScore: -20};

    const startEditing = (onCorrectScoreForPlayer = vi.fn()) => {
        renderPanel(true, {players: [submitted], onCorrectScoreForPlayer});
        fireEvent.click(screen.getByRole("button", {name: "Edit Bob's score"}));
        return screen.getByRole("textbox", {name: "Corrected score for Bob"}) as HTMLInputElement;
    };

    it("shows the submitted score as an edit button, prefilled when clicked", () => {
        const input = startEditing();
        expect(input.value).toBe("-20");
    });

    it("submits the corrected score and closes the editor", () => {
        const onCorrect = vi.fn();
        const input = startEditing(onCorrect);

        fireEvent.change(input, {target: {value: "45"}});
        fireEvent.click(screen.getByRole("button", {name: "Save corrected score for Bob"}));

        expect(onCorrect).toHaveBeenCalledWith("bob", 45);
        expect(screen.queryByRole("textbox", {name: "Corrected score for Bob"})).toBeNull();
    });

    it("submits on Enter", () => {
        const onCorrect = vi.fn();
        const input = startEditing(onCorrect);

        fireEvent.change(input, {target: {value: "15"}});
        fireEvent.keyDown(input, {key: "Enter"});

        expect(onCorrect).toHaveBeenCalledWith("bob", 15);
    });

    it("rejects invalid scores with a toast, using the shared score rules", () => {
        const onCorrect = vi.fn();
        const input = startEditing(onCorrect);

        fireEvent.change(input, {target: {value: "42"}});
        fireEvent.click(screen.getByRole("button", {name: "Save corrected score for Bob"}));

        expect(onCorrect).not.toHaveBeenCalled();
        expect(toast.error).toHaveBeenCalledWith("Score must be divisible by 5");
    });

    it("cancels without submitting", () => {
        const onCorrect = vi.fn();
        startEditing(onCorrect);

        fireEvent.click(screen.getByRole("button", {name: "Cancel editing Bob's score"}));

        expect(onCorrect).not.toHaveBeenCalled();
        screen.getByRole("button", {name: "Edit Bob's score"});
    });

    it("does not offer an edit for players who have not submitted", () => {
        renderPanel(true);
        expect(screen.queryByRole("button", {name: "Edit Bob's score"})).toBeNull();
    });
});
