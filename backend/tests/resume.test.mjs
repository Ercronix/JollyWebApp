import { describe, it, expect, beforeEach } from 'vitest';
import { loginAs, createLobbyWith, requireApp } from './helpers.mjs';

const LobbiesService = requireApp('../service/LobbiesService');

const HOUR = 60 * 60 * 1000;
const hoursFromNow = (hours) => new Date(Date.now() + hours * HOUR);

let alice, bob, mallory;

beforeEach(async () => {
    alice = await loginAs('Alice');
    bob = await loginAs('Bob');
    mallory = await loginAs('Mallory');
});

const historyEntry = async (client, lobbyId) =>
    (await client.get('/api/lobbies/history').expect(200)).body.find(l => l.id === lobbyId);

/**
 * The game from issue #88: a private lobby played on one phone, the admin plus a temporary player
 */
async function adminModeGame() {
    const { lobby, gameId } = await createLobbyWith(alice, [], { name: 'Family', isPrivate: true });
    const grandma = (await alice.post(`/api/games/${gameId}/addPlayer`, { playerName: 'Grandma' }).expect(200))
        .body.players.find(p => p.name === 'Grandma');
    await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);
    await alice.post(`/api/games/${gameId}/submitScoreForPlayer`, { playerId: grandma.userId, score: 20 }).expect(200);
    await alice.post(`/api/games/${gameId}/nextRound`).expect(200);
    return { lobby, gameId, grandma };
}

// Regression: issue #88 "Aus der History weiterspielen": an unfinished game in the history could not be continued
describe('resuming a game from the history', () => {
    it('unarchives a game archived when its last player left, and puts the player back as admin', async () => {
        const { lobby, gameId, grandma } = await adminModeGame();
        await alice.post(`/api/lobbies/${lobby.id}/leave`).expect(204);

        const res = await alice.post(`/api/lobbies/${lobby.id}/resume`).expect(200);

        expect(res.body.lobby).toEqual(expect.objectContaining({ id: lobby.id, gameId, accessCode: lobby.accessCode }));
        expect(await historyEntry(alice, lobby.id)).toEqual(expect.objectContaining({ archived: false }));
        const game = (await alice.get(`/api/games/${gameId}`).expect(200)).body;
        expect(game.lobbyPlayerIds).toEqual([alice.user.id]);
        expect(game.ownerId).toBe(alice.user.id);
        // The admin can carry on scoring for the temporary player
        await alice.post(`/api/games/${gameId}/submitScoreForPlayer`, { playerId: grandma.userId, score: 5 }).expect(200);
    });

    it('unarchives a game archived for being untouched for 72 hours', async () => {
        const { lobby, gameId } = await createLobbyWith(alice, [bob]);
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);
        await LobbiesService.archiveStaleLobbies(hoursFromNow(73));

        await bob.post(`/api/lobbies/${lobby.id}/resume`).expect(200);

        expect((await alice.get('/api/lobbies').expect(200)).body.map(l => l.id)).toEqual([lobby.id]);
        // Resuming touches the lobby, so the next hourly check doesn't archive it again straight away
        await LobbiesService.archiveStaleLobbies(new Date(Date.now() + HOUR));
        expect(await historyEntry(alice, lobby.id)).toEqual(expect.objectContaining({ archived: false }));
        // The owner stays the owner when they are still in the lobby
        expect((await bob.get(`/api/games/${gameId}`).expect(200)).body.ownerId).toBe(alice.user.id);
    });

    it('lets a past player back into a private lobby that is still running', async () => {
        const { lobby, gameId } = await createLobbyWith(alice, [bob], { isPrivate: true });
        await bob.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);
        await bob.post(`/api/lobbies/${lobby.id}/leave`).expect(204);

        await bob.post(`/api/lobbies/${lobby.id}/resume`).expect(200);

        const game = (await bob.get(`/api/games/${gameId}`).expect(200)).body;
        expect(game.lobbyPlayerIds).toEqual([alice.user.id, bob.user.id]);
        expect(game.players.filter(p => p.userId === bob.user.id)).toHaveLength(1);
    });

    it('forbids users who never played in the lobby, even in a public one', async () => {
        const { lobby, gameId } = await createLobbyWith(alice);
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 10 }).expect(200);
        await alice.post(`/api/lobbies/${lobby.id}/archive`).expect(204);

        await mallory.post(`/api/lobbies/${lobby.id}/resume`).expect(403);

        expect(await historyEntry(alice, lobby.id)).toEqual(expect.objectContaining({ archived: true }));
    });

    it('refuses to resume a finished game', async () => {
        const { lobby, gameId } = await createLobbyWith(alice);
        await alice.post(`/api/games/${gameId}/submitWinCondition`, { winCondition: 100 }).expect(200);
        await alice.post(`/api/games/${gameId}/submitScore`, { score: 100 }).expect(200);
        await alice.post(`/api/games/${gameId}/nextRound`).expect(200);
        await alice.post(`/api/lobbies/${lobby.id}/archive`).expect(204);

        await alice.post(`/api/lobbies/${lobby.id}/resume`).expect(409);
    });

    it('returns 404 for an unknown lobby', async () => {
        await alice.post('/api/lobbies/507f1f77bcf86cd799439011/resume').expect(404);
    });

    it('tells the history which games the user may resume', async () => {
        const { lobby } = await createLobbyWith(alice);

        expect(await historyEntry(alice, lobby.id)).toEqual(expect.objectContaining({ canResume: true }));
        expect(await historyEntry(mallory, lobby.id)).toEqual(expect.objectContaining({ canResume: false }));
    });

    it('gives the access code of a private lobby to its participants in the history', async () => {
        const { lobby } = await createLobbyWith(alice, [], { isPrivate: true });

        expect(await historyEntry(alice, lobby.id)).toEqual(expect.objectContaining({ accessCode: lobby.accessCode }));
    });
});
