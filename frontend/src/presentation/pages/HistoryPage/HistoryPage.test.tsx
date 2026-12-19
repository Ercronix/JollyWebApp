import {describe, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import type {Game, Lobby, Player} from "@/types";
import {LobbyCard} from "./HistoryPage";

const player = (userId: string, name: string, pointsHistory: number[]): Player => ({
    userId, name, pointsHistory, totalScore: pointsHistory.reduce((a, b) => a + b, 0),
    currentRoundScore: 0, hasSubmitted: false, createdAt: "2026-01-01",
});

const game: Game = {
    id: "g1",
    players: [player("a", "Anna", [10, 20]), player("b", "Bob", [5, 15])],
    currentDealer: "a",
    currentRound: 3,
    createdAt: "2026-01-01",
    isFinished: false,
    winner: null,
    winCondition: 1000,
};

vi.mock("@/core/api/hooks", () => ({
    useGameState: (gameId: string | undefined) => ({data: gameId ? game : undefined, isLoading: false}),
}));

const lobby: Lobby = {id: "l1", name: "Friday", playerCount: 2, createdAt: "2026-01-01", gameId: "g1"};

describe("LobbyCard", () => {
    // Issue #47: the score graph should also be shown in the history details
    it("shows the score graph in the expanded details", () => {
        render(<LobbyCard lobby={lobby} onDelete={vi.fn()}/>);

        fireEvent.click(screen.getByRole("button", {name: /Friday/}));

        const legend = screen.getByRole("list", {name: "Players"});
        expect(Array.from(legend.querySelectorAll("li")).map(li => li.textContent)).toEqual(["♠ Anna", "♥ Bob"]);
    });

    // Regression: issue #92 tapping a card left a square focus ring on its header, whose
    // corners the rounded card cut off; the ring must follow the card's corners and only
    // show for keyboard focus
    it("rounds the header's focus ring like the card and shows it only for keyboard focus", () => {
        render(<LobbyCard lobby={lobby} onDelete={vi.fn()}/>);
        const header = screen.getByRole("button", {name: /Friday/});

        expect(header.className).not.toMatch(/(^|\s)focus:ring/);
        expect(header.className).toMatch(/focus-visible:ring/);
        expect(header.className).toMatch(/(^|\s)rounded-\[15px\]/);

        fireEvent.click(header);

        // Expanded, the details continue below the header, so only its top corners are round
        expect(header.className).toMatch(/rounded-b-none/);
    });
});

// Regression: issue #88 "Aus der History weiterspielen": an unfinished game in the history could not be reached
describe("LobbyCard resume", () => {
    const expand = (shown: Lobby, onResume = vi.fn()) => {
        render(<LobbyCard lobby={shown} onDelete={vi.fn()} onResume={onResume}/>);
        fireEvent.click(screen.getByRole("button", {name: /Friday/}));
        return onResume;
    };

    it("offers to continue an unfinished game the user played in", () => {
        const onResume = expand({...lobby, archived: true, canResume: true});

        fireEvent.click(screen.getByRole("button", {name: "Continue game"}));

        expect(onResume).toHaveBeenCalledWith(expect.objectContaining({id: "l1"}));
    });

    it("does not offer it to users who never played in the game", () => {
        expand({...lobby, canResume: false});

        expect(screen.queryByRole("button", {name: "Continue game"})).toBeNull();
    });
});
