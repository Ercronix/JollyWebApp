import {describe, expect, it} from "vitest";
import type {Game, Player} from "@/types";
import {canEditOthersHistory, deriveGameState, listPlayers} from "./gameState";

const player = (userId: string, overrides: Partial<Player> = {}): Player => ({
    name: userId.toUpperCase(),
    userId,
    totalScore: 0,
    currentRoundScore: 0,
    hasSubmitted: false,
    pointsHistory: [],
    createdAt: "2026-01-01",
    ...overrides,
});

const game = (players: Player[], overrides: Partial<Game> = {}): Game => ({
    id: "g1",
    players,
    currentDealer: players[0]?.userId ?? "",
    currentRound: 1,
    createdAt: "2026-01-01",
    isFinished: false,
    winner: null,
    winCondition: 1000,
    ...overrides,
});

describe("listPlayers", () => {
    const players = [
        player("a", {totalScore: 50}),
        player("b", {totalScore: 120}),
        player("c", {totalScore: -10}),
    ];
    const summary = (ranked: boolean, list = players) =>
        listPlayers(list, ranked).map(({player: p, seat, rank}) => [p.userId, seat, rank]);

    it("keeps the turn order and gives no ranks when not ranked", () => {
        expect(summary(false)).toEqual([["a", 0, undefined], ["b", 1, undefined], ["c", 2, undefined]]);
    });

    it("lists the highest score first when ranked, and remembers each player's seat", () => {
        expect(summary(true)).toEqual([["b", 1, 1], ["a", 0, 2], ["c", 2, 3]]);
    });

    it("gives tied players the same rank, in turn order", () => {
        const tied = [player("a"), player("b", {totalScore: 80}), player("c", {totalScore: 80}), player("d")];

        expect(summary(true, tied)).toEqual([["b", 1, 1], ["c", 2, 1], ["a", 0, 3], ["d", 3, 3]]);
    });

    // The players come straight from the query cache, where their order is the turn order
    it("doesn't change the given players", () => {
        listPlayers(players, true);

        expect(players.map(p => p.userId)).toEqual(["a", "b", "c"]);
    });
});

describe("deriveGameState", () => {
    // Regression: an admin-removed player who scored stays in the game (hasLeft) but no longer plays
    it("leaves removed players out of the submissions and the current user", () => {
        const state = deriveGameState(
            game([player("a", {hasSubmitted: true}), player("b"), player("c", {hasSubmitted: true, hasLeft: true})]),
            "c",
        );

        expect(state.submittedCount).toBe(1);
        expect(state.activePlayerCount).toBe(2);
        expect(state.allPlayersSubmitted).toBe(false);
        expect(state.currentUserPlayer).toBeUndefined();
    });

    it("counts submissions and finds the current user and dealer", () => {
        const state = deriveGameState(
            game([player("a", {hasSubmitted: true}), player("b")], {currentDealer: "b"}),
            "a",
        );

        expect(state.submittedCount).toBe(1);
        expect(state.allPlayersSubmitted).toBe(false);
        expect(state.currentUserPlayer?.userId).toBe("a");
        expect(state.hasCurrentUserSubmitted).toBe(true);
        expect(state.currentDealer?.userId).toBe("b");
    });

    it("knows when everyone has submitted", () => {
        const state = deriveGameState(game([player("a", {hasSubmitted: true}), player("b", {hasSubmitted: true})]), "a");

        expect(state.allPlayersSubmitted).toBe(true);
    });

    it("returns the highest total score, including negative totals", () => {
        expect(deriveGameState(game([player("a", {totalScore: 120}), player("b", {totalScore: 300})]), "a").highestTotalScore).toBe(300);
        expect(deriveGameState(game([player("a", {totalScore: -20}), player("b", {totalScore: -5})]), "a").highestTotalScore).toBe(-5);
    });

    it("handles a missing game, an empty game and a user who isn't playing", () => {
        expect(deriveGameState(undefined, "a")).toMatchObject({allPlayersSubmitted: false, submittedCount: 0, highestTotalScore: 0});

        // An empty game must not count as "everyone submitted", or auto-advance would fire
        expect(deriveGameState(game([]), "a")).toMatchObject({allPlayersSubmitted: false, highestTotalScore: 0});

        const spectator = deriveGameState(game([player("b")]), "a");
        expect(spectator.currentUserPlayer).toBeUndefined();
        expect(spectator.hasCurrentUserSubmitted).toBe(false);
    });

    it("knows whether the current user is the lobby admin", () => {
        const players = [player("a"), player("b")];

        expect(deriveGameState(game(players, {ownerId: "a"}), "a").isOwner).toBe(true);
        expect(deriveGameState(game(players, {ownerId: "a"}), "b").isOwner).toBe(false);
        expect(deriveGameState(game(players), "a").isOwner).toBe(false);
    });

    it("knows when the current user is the last real player in the lobby", () => {
        const players = [player("a"), player("t", {isTemporary: true})];

        expect(deriveGameState(game(players, {lobbyPlayerIds: ["a"]}), "a").isLastLobbyPlayer).toBe(true);
        expect(deriveGameState(game(players, {lobbyPlayerIds: ["a", "b"]}), "a").isLastLobbyPlayer).toBe(false);
        expect(deriveGameState(game(players, {lobbyPlayerIds: ["b"]}), "a").isLastLobbyPlayer).toBe(false);
        expect(deriveGameState(game(players), "a").isLastLobbyPlayer).toBe(false);
    });

    // Same rule as GamesService.hasScores: decides whether leaving last archives or deletes
    it("knows whether anything has been scored", () => {
        expect(deriveGameState(game([player("a")]), "a").hasScores).toBe(false);
        expect(deriveGameState(game([player("a", {hasSubmitted: true})]), "a").hasScores).toBe(true);
        expect(deriveGameState(game([player("a")], {currentRound: 2}), "a").hasScores).toBe(true);
    });

    // Regression: issue #61 "win condition nach ende bearbeiten können" and
    // issue #62 "nach spielende punkte bearbeiten unmöglich machen" -
    // scores and the win condition could still be edited after the game had ended
    it("locks scores and the win condition once the game is over", () => {
        expect(deriveGameState(game([player("a")]), "a").isEditable).toBe(true);
        expect(deriveGameState(game([player("a")], {isFinished: true, winner: "a"}), "a").isEditable).toBe(false);
        expect(deriveGameState(undefined, "a").isEditable).toBe(false);
    });
});

// Issue #50: the admin should be able to edit the past scores of the players they added
describe("canEditOthersHistory", () => {
    const guest = player("g", {isTemporary: true});

    it("lets the admin edit a guest's history without admin mode", () => {
        expect(canEditOthersHistory(guest, {isOwner: true, isAdminMode: false})).toBe(true);
    });

    it("needs admin mode for real players' history", () => {
        expect(canEditOthersHistory(player("b"), {isOwner: true, isAdminMode: false})).toBe(false);
        expect(canEditOthersHistory(player("b"), {isOwner: true, isAdminMode: true})).toBe(true);
    });

    it("never lets other players edit someone's history", () => {
        expect(canEditOthersHistory(guest, {isOwner: false, isAdminMode: false})).toBe(false);
        expect(canEditOthersHistory(player("b"), {isOwner: false, isAdminMode: true})).toBe(false);
    });
});
