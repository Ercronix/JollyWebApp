import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen, waitFor} from "@testing-library/react";
import {PlayerHistoryModal} from ".";
import type {Player} from "@/types";

const bob: Player = {
    name: "Bob", userId: "bob", totalScore: 30, currentRoundScore: 0, hasSubmitted: false,
    pointsHistory: [10, 20], createdAt: "2026-01-01",
};

const baseProps = {isOpen: true, onClose: vi.fn(), player: bob, currentUserId: "alice", gameId: "g1"};

describe("PlayerHistoryModal", () => {
    it("does not let players edit someone else's history", () => {
        render(<PlayerHistoryModal {...baseProps} onUpdateScore={vi.fn()}/>);

        expect(screen.queryByRole("button", {name: "Edit"})).toBeNull();
    });

    it("lets the admin edit someone else's history", async () => {
        const onUpdateScore = vi.fn().mockResolvedValue(undefined);
        render(<PlayerHistoryModal {...baseProps} canEditOthers onUpdateScore={onUpdateScore}/>);

        fireEvent.click(screen.getAllByRole("button", {name: "Edit"})[1]);
        fireEvent.change(screen.getByDisplayValue("20"), {target: {value: "25"}});
        fireEvent.click(screen.getByRole("button", {name: "Save"}));

        await waitFor(() => expect(onUpdateScore).toHaveBeenCalledWith(1, 25));
    });

    // Regression: issue #62 "nach spielende punkte bearbeiten unmöglich machen" -
    // players could still edit their scores after the game had ended
    it("offers no editing once the game is over", () => {
        render(<PlayerHistoryModal {...baseProps} currentUserId="bob" canEditOthers readOnly onUpdateScore={vi.fn()}/>);

        expect(screen.queryByRole("button", {name: "Edit"})).toBeNull();
        expect(screen.queryByText(/Admin mode/)).toBeNull();
    });

    it("closes an open edit when the game ends", () => {
        const {rerender} = render(<PlayerHistoryModal {...baseProps} currentUserId="bob" onUpdateScore={vi.fn()}/>);
        fireEvent.click(screen.getAllByRole("button", {name: "Edit"})[0]);
        expect(screen.getByRole("button", {name: "Save"})).toBeTruthy();

        rerender(<PlayerHistoryModal {...baseProps} currentUserId="bob" readOnly onUpdateScore={vi.fn()}/>);

        expect(screen.queryByRole("button", {name: "Save"})).toBeNull();
        expect(screen.queryByRole("textbox")).toBeNull();
    });

    // Regression: issue #86 "Minus/Plus Button redesign" - pressing ± must not close the
    // correction field or lose the typed value
    it("keeps the correction field open and focused when toggling the sign", () => {
        render(<PlayerHistoryModal {...baseProps} canEditOthers onUpdateScore={vi.fn()}/>);
        fireEvent.click(screen.getAllByRole("button", {name: "Edit"})[1]);
        const input = screen.getByDisplayValue("20") as HTMLInputElement;
        const toggle = screen.getByRole("button", {name: "Toggle minus"});

        expect(fireEvent.mouseDown(toggle)).toBe(false);
        fireEvent.click(toggle);

        expect(input.value).toBe("-20");
        expect(document.activeElement).toBe(input);
        fireEvent.change(input, {target: {value: "-20-"}});
        expect(input.value).toBe("-20");
    });
});
