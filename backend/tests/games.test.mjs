import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import { app, loginAs, createLobbyWith, requireApp } from './helpers.mjs';

const Lobby = requireApp('../models/Lobby');

let alice, bob, mallory, gameId;

const game = async () => (await alice.get(`/api/games/${gameId}`).expect(200)).body;
const player = async (client) => (await game()).players.find(p => p.userId === client.user.id);

async function playRound(scores) {
    for (const [client, score] of scores) {
        await client.post(`/api/games/${gameId}/submitScore`, { score }).expect(200);
    }
    return (await alice.post(`/api/games/${gameId}/nextRound`).expect(200)).body;
}

beforeEach(async () => {
    alice = await loginAs('Alice');
    bob = await loginAs('Bob');
    mallory = await loginAs('Mallory');
    ({ gameId } = await createLobbyWith(alice, [bob]));
});

describe('access control', () => {
    it.each([
        ['submitScore', { score: 10 }],
        ['nextRound', {}],
        ['resetRound', {}],
        ['reorderPlayers', { fromIndex: 0, toIndex: 1 }],
        ['submitWinCondition', { winCondition: 500 }],
        ['updateHistoryScore', { roundIndex: 0, newScore: 10 }],
        ['addPlayer', { playerName: 'Ghost' }],
        ['removePlayer', { playerId: 'x' }],
        ['submitScoreForPlayer', { playerId: 'x', score: 10 }],
        ['updateHistoryScoreForPlayer', { playerId: 'x', roundIndex: 0, newScore: 10 }],
    ])('forbids non-players from %s', async (action, body) => {
        await mallory.post(`/api/games/${gameId}/${action}`, body).expect(403);
    });

    it('forbids outsiders from reading a private game', async () => {
        const { gameId: privateGameId } = await createLobbyWith(alice, [], { isPrivate: true });

        await mallory.get(`/api/games/${privateGameId}`).expect(403);
        await mallory.get(`/api/games/${privateGameId}/events?sessionId=${mallory.sessionId}`).expect(403);
    });

    it('lets anyone read a public game', async () => {
        await mallory.get(`/api/games/${gameId}`).expect(200);
    });

    it('lets a former participant read a private game', async () => {
        const { lobby, gameId: privateGameId } = await createLobbyWith(alice, [], { isPrivate: true });
        await bob.post('/api/lobbies/join-by-code', { accessCode: lobby.accessCode }).expect(200);

        await bob.post(`/api/lobbies/${lobby.id}/leave`).expect(204);

        await bob.get(`/api/games/${privateGameId}`).expect(200);
    });

    it('returns 400 for a malformed game id and 404 for an unknown one', async () => {
        await alice.get('/api/games/not-an-id').expect(400);
        await alice.get('/api/games/000000000000000000000000').expect(404);
    });
});

describe('submitting scores', () => {
    it('records the score for the session user, ignoring playerId in the body', async () => {
        const res = await alice.post(`/api/games/${gameId}/submitScore`, { score: 20, playerId: bob.user.id }).expect(200);

        expect(res.body.player.userId).toBe(alice.user.id);
        expect((await player(bob)).hasSubmitted).toBe(false);
    });

    it.each([7, 2.5, '10', null, 1e9])('rejects invalid score %j', async (score) => {
        await alice.post(`/api/games/${gameId}/submitScore`, { score }).expect(400);
    });

    it('accepts negative scores divisible by 5', async () => {
        await alice.post(`/api/games/${gameId}/submitScore`, { score: -25 }).expect(200);
    });

    it('rejects a second submission in the same round', async () => {
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);

        await alice.post(`/api/games/${gameId}/submitScore`, { score: 20 }).expect(400);
    });
});

describe('rounds', () => {
    it('adds the round scores to the totals and history, and rotates the dealer', async () => {
        const before = await game();

        const res = await playRound([[alice, 10], [bob, 25]]);

        expect(res.game.currentRound).toBe(2);
        expect(await player(alice)).toMatchObject({ totalScore: 10, pointsHistory: [10], hasSubmitted: false });
        expect(await player(bob)).toMatchObject({ totalScore: 25, pointsHistory: [25], hasSubmitted: false });
        expect(before.currentDealer).toBe(alice.user.id);
        expect(res.game.currentDealer).toBe(bob.user.id);
    });

    it('refuses to advance before everyone submitted', async () => {
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);

        await alice.post(`/api/games/${gameId}/nextRound`).expect(400);
    });

    // Regression: issue #13 "Failed to submit points on random occasions" -
    // one failed operation used to lock the game for everyone until a restart
    it('keeps working after a failed operation', async () => {
        await alice.post(`/api/games/${gameId}/nextRound`).expect(400);

        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);
        await bob.post(`/api/games/${gameId}/submitScore`, { score: 15 }).expect(200);
        await alice.post(`/api/games/${gameId}/nextRound`).expect(200);
    });

    // Every client with auto-advance enabled requests the next round at the same time
    it('advances exactly one round when several clients request it concurrently', async () => {
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);
        await bob.post(`/api/games/${gameId}/submitScore`, { score: 15 }).expect(200);

        const results = await Promise.all([
            alice.post(`/api/games/${gameId}/nextRound`),
            bob.post(`/api/games/${gameId}/nextRound`),
            alice.post(`/api/games/${gameId}/nextRound`),
        ]);

        expect(results.map(r => r.status).sort()).toEqual([200, 400, 400]);
        expect((await game()).currentRound).toBe(2);
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 5 }).expect(200);
    });

    it('offers no way to skip players who have not submitted', async () => {
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);

        await bob.post(`/admin/games/${gameId}/forceNextRound`).expect(404);
        await bob.post(`/api/games/${gameId}/nextRound`).expect(400);

        expect((await game()).currentRound).toBe(1);
    });

    it('resets the submissions of the current round', async () => {
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);

        await bob.post(`/api/games/${gameId}/resetRound`).expect(200);

        expect(await player(alice)).toMatchObject({ hasSubmitted: false, currentRoundScore: 0 });
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 20 }).expect(200);
    });
});

describe('ending the game', () => {
    // Issue #93: the default win condition is 1500
    it('starts a new game with a win condition of 1500', async () => {
        expect((await game()).winCondition).toBe(1500);

        const Game = requireApp('../models/Game');
        expect(new Game().winCondition).toBe(1500);
    });

    it('does not end the game below the default win condition of 1500', async () => {
        const res = await playRound([[alice, 1495], [bob, 0]]);

        expect(res.game.isFinished).toBe(false);
    });

    it('ends the game when a player reaches the win condition', async () => {
        await alice.post(`/api/games/${gameId}/submitWinCondition`, { winCondition: 100 }).expect(200);

        const res = await playRound([[alice, 100], [bob, 50]]);

        expect(res.game).toMatchObject({ isFinished: true, winner: alice.user.id });
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(400);
    });

    // Issue #48: the game timer needs to know when the game ended
    it('records when the game ended', async () => {
        await alice.post(`/api/games/${gameId}/submitWinCondition`, { winCondition: 100 }).expect(200);
        expect((await game()).finishedAt).toBeNull();

        const before = Date.now();
        await playRound([[alice, 100], [bob, 50]]);

        const { createdAt, finishedAt } = await game();
        expect(new Date(finishedAt).getTime()).toBeGreaterThanOrEqual(before);
        expect(new Date(finishedAt).getTime()).toBeGreaterThanOrEqual(new Date(createdAt).getTime());
    });

    // Regression: issue #62 "nach spielende punkte bearbeiten unmöglich machen" -
    // players could still correct their scores after the game had ended
    it.each([
        ['updateHistoryScore', () => ({ roundIndex: 0, newScore: 500 })],
        ['updateHistoryScoreForPlayer', () => ({ playerId: bob.user.id, roundIndex: 0, newScore: 500 })],
        ['submitScoreForPlayer', () => ({ playerId: bob.user.id, score: 500 })],
    ])('rejects %s once the game has ended', async (action, body) => {
        await alice.post(`/api/games/${gameId}/submitWinCondition`, { winCondition: 100 }).expect(200);
        await playRound([[alice, 100], [bob, 50]]);

        const res = await alice.post(`/api/games/${gameId}/${action}`, body()).expect(400);

        expect(res.body.message).toBe('Game has already ended');
        expect(await player(alice)).toMatchObject({ totalScore: 100, pointsHistory: [100] });
        expect(await player(bob)).toMatchObject({ totalScore: 50, pointsHistory: [50] });
        expect(await game()).toMatchObject({ isFinished: true, winner: alice.user.id });
    });

    // Regression: issue #61 "win condition nach ende bearbeiten können" -
    // the win condition could still be changed after the game had ended
    it('rejects changing the win condition once the game has ended', async () => {
        await alice.post(`/api/games/${gameId}/submitWinCondition`, { winCondition: 100 }).expect(200);
        await playRound([[alice, 100], [bob, 50]]);

        const res = await bob.post(`/api/games/${gameId}/submitWinCondition`, { winCondition: 5000 }).expect(400);

        expect(res.body.message).toBe('Game has already ended');
        expect(await game()).toMatchObject({ isFinished: true, winner: alice.user.id, winCondition: 100 });
    });

    it.each([99, 10001, 150.5])('rejects win condition %j', async (winCondition) => {
        await alice.post(`/api/games/${gameId}/submitWinCondition`, { winCondition }).expect(400);
    });
});

describe('editing history', () => {
    it('updates the requesting player\'s own round score and total', async () => {
        await playRound([[alice, 10], [bob, 20]]);

        await alice.post(`/api/games/${gameId}/updateHistoryScore`, { roundIndex: 0, newScore: 30, playerId: bob.user.id }).expect(200);

        expect(await player(alice)).toMatchObject({ totalScore: 30, pointsHistory: [30] });
        expect(await player(bob)).toMatchObject({ totalScore: 20, pointsHistory: [20] });
    });

    it('rejects rounds that have not been played', async () => {
        await alice.post(`/api/games/${gameId}/updateHistoryScore`, { roundIndex: 0, newScore: 30 }).expect(400);
    });

    it('lets the admin correct another player\'s round score and total', async () => {
        await playRound([[alice, 10], [bob, 20]]);
        await playRound([[alice, 10], [bob, 20]]);

        await alice.post(`/api/games/${gameId}/updateHistoryScoreForPlayer`, { playerId: bob.user.id, roundIndex: 0, newScore: 50 }).expect(200);

        expect(await player(bob)).toMatchObject({ totalScore: 70, pointsHistory: [50, 20] });
        expect(await player(alice)).toMatchObject({ totalScore: 20, pointsHistory: [10, 10] });
    });

    it('lets the admin correct a temporary player\'s score', async () => {
        const temp = (await alice.post(`/api/games/${gameId}/addPlayer`, { playerName: 'Grandma' }).expect(200)).body
            .players.find(p => p.name === 'Grandma');
        await alice.post(`/api/games/${gameId}/submitScoreForPlayer`, { playerId: temp.userId, score: 15 }).expect(200);
        await playRound([[alice, 10], [bob, 20]]);

        await alice.post(`/api/games/${gameId}/updateHistoryScoreForPlayer`, { playerId: temp.userId, roundIndex: 0, newScore: 25 }).expect(200);

        expect((await game()).players.find(p => p.userId === temp.userId)).toMatchObject({ totalScore: 25, pointsHistory: [25] });
    });

    it.each([
        [{ roundIndex: 0, newScore: 7 }],
        [{ roundIndex: -1, newScore: 10 }],
        [{ roundIndex: 5, newScore: 10 }],
        [{ playerId: 'unknown', roundIndex: 0, newScore: 10 }],
    ])('rejects admin history edits with %j', async (body) => {
        await playRound([[alice, 10], [bob, 20]]);

        await alice.post(`/api/games/${gameId}/updateHistoryScoreForPlayer`, { playerId: bob.user.id, ...body }).expect(400);
    });

    // Issue #90 "Admin Mode verbesserung": the admin could only fix a mistyped score once
    // the whole round was in, so a current-round score must be correctable right away
    describe('current round (issue #90)', () => {
        it('lets the admin correct a score already submitted in the current round', async () => {
            await playRound([[alice, 10], [bob, 20]]);
            await bob.post(`/api/games/${gameId}/submitScore`, { score: 30 }).expect(200);

            const res = await alice.post(`/api/games/${gameId}/updateHistoryScoreForPlayer`, { playerId: bob.user.id, roundIndex: 1, newScore: -40 }).expect(200);

            expect(res.body.players.find(p => p.userId === bob.user.id)).toMatchObject({ currentRoundScore: -40, hasSubmitted: true });
            expect(await player(bob)).toMatchObject({ currentRoundScore: -40, hasSubmitted: true, totalScore: 20, pointsHistory: [20] });
            expect(await player(alice)).toMatchObject({ hasSubmitted: false, currentRoundScore: 0 });
        });

        it('lets the admin correct their own and a temporary player\'s current-round score', async () => {
            const temp = (await alice.post(`/api/games/${gameId}/addPlayer`, { playerName: 'Grandma' }).expect(200)).body
                .players.find(p => p.name === 'Grandma');
            await alice.post(`/api/games/${gameId}/submitScoreForPlayer`, { playerId: temp.userId, score: 15 }).expect(200);
            await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);

            await alice.post(`/api/games/${gameId}/updateHistoryScoreForPlayer`, { playerId: temp.userId, roundIndex: 0, newScore: 25 }).expect(200);
            await alice.post(`/api/games/${gameId}/updateHistoryScoreForPlayer`, { playerId: alice.user.id, roundIndex: 0, newScore: 5 }).expect(200);

            const { players } = await game();
            expect(players.find(p => p.userId === temp.userId)).toMatchObject({ currentRoundScore: 25, hasSubmitted: true });
            expect(players.find(p => p.userId === alice.user.id)).toMatchObject({ currentRoundScore: 5, hasSubmitted: true });
        });

        it('carries the corrected score into the history when the round ends', async () => {
            await bob.post(`/api/games/${gameId}/submitScore`, { score: 30 }).expect(200);
            await alice.post(`/api/games/${gameId}/updateHistoryScoreForPlayer`, { playerId: bob.user.id, roundIndex: 0, newScore: 35 }).expect(200);
            await playRound([[alice, 10]]);

            expect(await player(bob)).toMatchObject({ totalScore: 35, pointsHistory: [35] });
        });

        it('rejects correcting a current-round score that has not been submitted', async () => {
            const res = await alice.post(`/api/games/${gameId}/updateHistoryScoreForPlayer`, { playerId: bob.user.id, roundIndex: 0, newScore: 10 }).expect(400);

            expect(res.body.message).toBe('Player has not submitted a score this round');
            expect(await player(bob)).toMatchObject({ hasSubmitted: false, currentRoundScore: 0 });
        });

        it('rejects non-admins correcting a current-round score', async () => {
            await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);

            await bob.post(`/api/games/${gameId}/updateHistoryScoreForPlayer`, { playerId: alice.user.id, roundIndex: 0, newScore: 50 }).expect(403);
            await alice.post(`/api/games/${gameId}/updateHistoryScore`, { roundIndex: 0, newScore: 50 }).expect(400);

            expect(await player(alice)).toMatchObject({ currentRoundScore: 10 });
        });
    });
});

describe('player management', () => {
    it('adds temporary players that the admin can submit scores for', async () => {
        const res = await alice.post(`/api/games/${gameId}/addPlayer`, { playerName: 'Grandma' }).expect(200);
        const temp = res.body.players.find(p => p.name === 'Grandma');

        expect(temp.isTemporary).toBe(true);
        await alice.post(`/api/games/${gameId}/submitScoreForPlayer`, { playerId: temp.userId, score: 15 }).expect(200);
    });

    it('gives late-joining players a zero-filled history so they can submit', async () => {
        await playRound([[alice, 10], [bob, 20]]);
        const res = await alice.post(`/api/games/${gameId}/addPlayer`, { playerName: 'Late' }).expect(200);
        const late = res.body.players.find(p => p.name === 'Late');

        expect(late.pointsHistory).toEqual([0]);
        await alice.post(`/api/games/${gameId}/submitScoreForPlayer`, { playerId: late.userId, score: 5 }).expect(200);
    });

    it('rejects duplicate player names', async () => {
        await alice.post(`/api/games/${gameId}/addPlayer`, { playerName: 'alice' }).expect(400);
    });

    it('removes players and hands the dealer role on', async () => {
        await alice.post(`/api/games/${gameId}/reorderPlayers`, { fromIndex: 1, toIndex: 0 }).expect(200);

        await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: bob.user.id }).expect(200);

        const after = (await alice.get(`/api/games/${gameId}`)).body;
        expect(after.players.map(p => p.userId)).toEqual([alice.user.id]);
        expect(after.currentDealer).toBe(alice.user.id);
    });

    // Regression: removing a real player deleted their scores (e.g. someone who had to go and forgot to leave)
    it('keeps the scores of a removed player who already played', async () => {
        await playRound([[alice, 10], [bob, 20]]);

        await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: bob.user.id }).expect(200);

        expect(await player(bob)).toEqual(expect.objectContaining({ totalScore: 20, pointsHistory: [20], hasLeft: true }));
    });

    it('keeps a score the removed player already submitted this round', async () => {
        await bob.post(`/api/games/${gameId}/submitScore`, { score: 15 }).expect(200);
        await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: bob.user.id }).expect(200);

        await playRound([[alice, 10]]);

        expect(await player(bob)).toEqual(expect.objectContaining({ totalScore: 15, pointsHistory: [15] }));
    });

    it('plays on without a removed player, scoring them 0', async () => {
        await playRound([[alice, 10], [bob, 20]]);
        await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: bob.user.id }).expect(200);

        await playRound([[alice, 5]]);
        await playRound([[alice, 5]]);

        expect(await player(bob)).toEqual(expect.objectContaining({ totalScore: 20, pointsHistory: [20, 0, 0] }));
    });

    it('does not let a removed player submit scores', async () => {
        await playRound([[alice, 10], [bob, 20]]);
        await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: bob.user.id }).expect(200);

        await bob.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(403);
        await alice.post(`/api/games/${gameId}/submitScoreForPlayer`, { playerId: bob.user.id, score: 10 }).expect(400);
    });

    it('never makes a removed player the dealer', async () => {
        ({ gameId } = await createLobbyWith(alice, [bob, mallory]));
        await playRound([[alice, 10], [bob, 20], [mallory, 30]]);
        expect((await game()).currentDealer).toBe(bob.user.id);

        await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: bob.user.id }).expect(200);
        expect((await game()).currentDealer).toBe(mallory.user.id);

        await playRound([[alice, 10], [mallory, 30]]);
        expect((await game()).currentDealer).toBe(alice.user.id);
        await playRound([[alice, 10], [mallory, 30]]);
        expect((await game()).currentDealer).toBe(mallory.user.id);
    });

    it('lets a removed player rejoin with their scores', async () => {
        let lobby;
        ({ lobby, gameId } = await createLobbyWith(alice, [bob]));
        await playRound([[alice, 10], [bob, 20]]);
        await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: bob.user.id }).expect(200);
        await playRound([[alice, 5]]);

        await bob.post(`/api/lobbies/${lobby.id}/leave`).expect(204);
        await bob.post(`/api/lobbies/${lobby.id}/join`).expect(200);

        expect(await player(bob)).toEqual(expect.objectContaining({ totalScore: 20, pointsHistory: [20, 0], hasLeft: false }));
        await playRound([[alice, 5], [bob, 10]]);
        expect((await player(bob)).totalScore).toBe(30);
    });

    describe('removing a temporary player', () => {
        let temp;

        const tempPlayer = async () => (await game()).players.find(p => p.userId === temp.userId);
        const addTemp = async (name) =>
            (await alice.post(`/api/games/${gameId}/addPlayer`, { playerName: name }).expect(200))
                .body.players.find(p => p.name.toLowerCase() === name.toLowerCase());
        const playRoundWithTemp = async (tempScore, scores) => {
            await alice.post(`/api/games/${gameId}/submitScoreForPlayer`, { playerId: temp.userId, score: tempScore }).expect(200);
            return playRound(scores);
        };

        beforeEach(async () => {
            temp = await addTemp('Grandma');
        });

        // Regression: issue #87 removing a temporary player who already scored in admin mode
        // deleted them, so they vanished from the chart and from the history
        it('keeps the scores of a removed temporary player who already played', async () => {
            await playRoundWithTemp(30, [[alice, 10], [bob, 20]]);

            await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: temp.userId }).expect(200);

            expect(await tempPlayer()).toEqual(expect.objectContaining({ totalScore: 30, pointsHistory: [30], hasLeft: true }));
            await playRound([[alice, 5], [bob, 5]]);
            expect(await tempPlayer()).toEqual(expect.objectContaining({ totalScore: 30, pointsHistory: [30, 0] }));
        });

        // Regression: issue #87 the removed temporary player must stay in the finished game shown in the history
        it('keeps a removed temporary player in the finished game', async () => {
            await playRoundWithTemp(30, [[alice, 10], [bob, 20]]);
            await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: temp.userId }).expect(200);

            await alice.post(`/api/games/${gameId}/submitWinCondition`, { winCondition: 100 }).expect(200);
            await playRound([[alice, 100], [bob, 5]]);

            const finished = await game();
            expect(finished.isFinished).toBe(true);
            expect(finished.players).toEqual(expect.arrayContaining([
                expect.objectContaining({ name: 'Grandma', totalScore: 30, pointsHistory: [30, 0] })
            ]));
        });

        it('still deletes a temporary player who has not played', async () => {
            await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: temp.userId }).expect(200);

            expect(await tempPlayer()).toBeUndefined();
        });

        it('brings a removed temporary player back with their scores when re-added by name', async () => {
            await playRoundWithTemp(30, [[alice, 10], [bob, 20]]);
            await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: temp.userId }).expect(200);
            await playRound([[alice, 5], [bob, 5]]);

            const back = await addTemp('grandma');

            expect(back).toEqual(expect.objectContaining({ userId: temp.userId, totalScore: 30, pointsHistory: [30, 0], hasLeft: false }));
            await playRoundWithTemp(15, [[alice, 5], [bob, 5]]);
            expect((await tempPlayer()).totalScore).toBe(45);
        });
    });

    it('reorders players and makes the first one dealer', async () => {
        const res = await alice.post(`/api/games/${gameId}/reorderPlayers`, { fromIndex: 1, toIndex: 0 }).expect(200);

        expect(res.body.players.map(p => p.userId)).toEqual([bob.user.id, alice.user.id]);
        expect(res.body.currentDealer).toBe(bob.user.id);
        await alice.post(`/api/games/${gameId}/reorderPlayers`, { fromIndex: 0, toIndex: 5 }).expect(400);
    });
});

describe('live events', () => {
    let server, baseUrl;

    beforeAll(async () => {
        server = app.listen(0);
        await new Promise(resolve => server.once('listening', resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    afterAll(() => new Promise(resolve => server.close(resolve)));

    // Opens the stream, reads the first event and closes the connection
    async function firstEvent(path, headers = {}) {
        const controller = new AbortController();
        const res = await fetch(baseUrl + path, { headers, signal: controller.signal });
        if (res.status !== 200) {
            return { status: res.status };
        }
        const reader = res.body.getReader();
        const { value } = await reader.read();
        controller.abort();
        return { status: res.status, type: res.headers.get('content-type'), data: new TextDecoder().decode(value) };
    }

    it('streams events to authenticated clients', async () => {
        const res = await firstEvent(`/api/games/${gameId}/events`, { 'x-session-id': alice.sessionId });

        expect(res.status).toBe(200);
        expect(res.type).toContain('text/event-stream');
        expect(res.data).toContain('"type":"CONNECTED"');
    });

    it('accepts the session as a query parameter (EventSource cannot send headers)', async () => {
        const res = await firstEvent(`/api/games/${gameId}/events?sessionId=${alice.sessionId}`);

        expect(res.status).toBe(200);
    });

    it('rejects unauthenticated clients', async () => {
        expect((await firstEvent(`/api/games/${gameId}/events`)).status).toBe(401);
    });
});

describe('lobby admin', () => {
    it('reports the owner in the game state', async () => {
        expect((await game()).ownerId).toBe(alice.user.id);
    });

    it.each([
        ['/api/games/:id/addPlayer', { playerName: 'Ghost' }],
        ['/api/games/:id/removePlayer', () => ({ playerId: alice.user.id })],
        ['/api/games/:id/submitScoreForPlayer', () => ({ playerId: alice.user.id, score: 10 })],
        ['/api/games/:id/updateHistoryScoreForPlayer', () => ({ playerId: alice.user.id, roundIndex: 0, newScore: 10 })],
    ])('forbids other players from %s', async (path, body) => {
        const res = await bob.post(path.replace(':id', gameId), typeof body === 'function' ? body() : body).expect(403);

        expect(res.body.message).toBe('Only the lobby admin can do this');
    });

    it('does not let the admin remove themselves', async () => {
        const res = await alice.post(`/api/games/${gameId}/removePlayer`, { playerId: alice.user.id }).expect(400);

        expect(res.body.message).toBe('Use Leave to leave the lobby');
    });

    it('treats the creator of a lobby from before owners were tracked as admin', async () => {
        await Lobby.updateOne({ gameId }, { $unset: { ownerId: 1 } });

        await alice.post(`/api/games/${gameId}/addPlayer`, { playerName: 'Ghost' }).expect(200);
        expect((await game()).ownerId).toBe(alice.user.id);
    });
});

describe('round times', () => {
    // Issue #48: per-round times need to know when each round ended
    it('records when each round ends', async () => {
        expect((await game()).roundEndedAt).toEqual([]);
        const before = Date.now();

        await playRound([[alice, 10], [bob, 20]]);
        await playRound([[alice, 10], [bob, 20]]);

        const { createdAt, roundEndedAt } = await game();
        expect(roundEndedAt).toHaveLength(2);
        const times = roundEndedAt.map(t => new Date(t).getTime());
        expect(times[0]).toBeGreaterThanOrEqual(Math.max(before, new Date(createdAt).getTime()));
        expect(times[1]).toBeGreaterThanOrEqual(times[0]);
    });

    it('records the final round at the moment the game ends', async () => {
        await alice.post(`/api/games/${gameId}/submitWinCondition`, { winCondition: 100 }).expect(200);

        await playRound([[alice, 100], [bob, 50]]);

        const { roundEndedAt, finishedAt } = await game();
        expect(roundEndedAt).toEqual([finishedAt]);
    });

    it('does not record a round end when the round is reset', async () => {
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);
        await bob.post(`/api/games/${gameId}/resetRound`).expect(200);

        expect((await game()).roundEndedAt).toEqual([]);
    });
});
