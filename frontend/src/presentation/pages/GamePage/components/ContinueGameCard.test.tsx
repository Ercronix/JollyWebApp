import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import {ContinueGameCard} from "./ContinueGameCard";

// Issue #89: after a win, players can raise the win condition and keep playing
describe("ContinueGameCard", () => {
    const setup = (onContinue = vi.fn().mockResolvedValue(undefined), onError = vi.fn()) => {
        render(<ContinueGameCard topScore={1045} isPending={false} onContinue={onContinue} onError={onError}/>);
        return {onContinue, onError};
    };

    it("offers to keep playing without showing the form", () => {
        setup();

        expect(screen.getByRole("button", {name: /keep playing/i})).toBeTruthy();
        expect(screen.queryByLabelText(/new win condition/i)).toBeNull();
    });

    it("suggests a goal above the top score", () => {
        setup();
        fireEvent.click(screen.getByRole("button", {name: /keep playing/i}));

        expect(Number((screen.getByLabelText(/new win condition/i) as HTMLInputElement).value)).toBeGreaterThan(1045);
    });

    it("continues with the entered win condition", () => {
        const {onContinue} = setup();
        fireEvent.click(screen.getByRole("button", {name: /keep playing/i}));

        fireEvent.change(screen.getByLabelText(/new win condition/i), {target: {value: "1500"}});
        fireEvent.click(screen.getByRole("button", {name: /^continue/i}));

        expect(onContinue).toHaveBeenCalledWith(1500);
    });

    it("reports a win condition the winner has already reached instead of sending it", () => {
        const {onContinue, onError} = setup();
        fireEvent.click(screen.getByRole("button", {name: /keep playing/i}));

        fireEvent.change(screen.getByLabelText(/new win condition/i), {target: {value: "1000"}});
        fireEvent.click(screen.getByRole("button", {name: /^continue/i}));

        expect(onError).toHaveBeenCalledWith("Win condition must be above the top score of 1045 to continue the game");
        expect(onContinue).not.toHaveBeenCalled();
    });

    it("can be cancelled", () => {
        setup();
        fireEvent.click(screen.getByRole("button", {name: /keep playing/i}));

        fireEvent.click(screen.getByRole("button", {name: /cancel/i}));

        expect(screen.queryByLabelText(/new win condition/i)).toBeNull();
    });
});
