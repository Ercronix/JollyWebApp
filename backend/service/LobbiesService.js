'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
const config = require('../config');
const Lobby = require('../models/Lobby');
const Game = require('../models/Game');
const GamesService = require('./GamesService');
const EventService = require('./EventService');
const OperationQueue = require('../utils/operationQueue');

class LobbiesService {
    constructor() {
        // Serializes changes per lobby, so concurrent joins/leaves don't overwrite each other
        this.queue = new OperationQueue('LobbiesService');
    }

    async createLobby(name, userId, username, isPrivate = false) {
        const lobby = new Lobby({
            name,
            playerCount: 0,
            players: [],
            createdBy: userId,
            ownerId: userId,
            archived: false,
            isPrivate: isPrivate
        });

        if (isPrivate) {
            lobby.accessCode = await this.generateAccessCode();
        }

        if (userId && username) {
            lobby.players.push({ userId, name: username });
            lobby.playerCount = 1;
            lobby.participants.push(userId);
        }

        await lobby.save();

        if (userId && username) {
            const game = await GamesService.createGame(lobby._id, lobby.players);
            lobby.gameId = game._id;
            await lobby.save();
        }

        return lobby;
    }

    async listLobbies() {
        const lobbies = await Lobby.find(undefined, undefined, undefined);

        return lobbies
            .filter(lobby => !lobby.archived && !lobby.isPrivate)
            .map(lobby => ({
                id: lobby._id,
                name: lobby.name,
                playerCount: lobby.playerCount,
                createdAt: lobby.createdAt,
                gameId: lobby.gameId,
                archived: lobby.archived,
                isPrivate: lobby.isPrivate
            }));
    }

    /**
     * All lobbies for the history page. Private lobbies are only listed for their creator and players.
     */
    async listAllLobbies(userId) {
        const lobbies = await Lobby.find(undefined, undefined, undefined);

        return lobbies
            .filter(lobby => this.canViewLobby(lobby, userId))
            .map(lobby => {
                const canResume = this.canResumeLobby(lobby, userId);
                return {
                    ...this.getLobbyResponse(lobby),
                    archived: !!lobby.archived,
                    canResume,
                    // Only participants see private lobbies here, and they need the code to bring others back
                    ...(lobby.isPrivate && canResume && { accessCode: lobby.accessCode }),
                };
            });
    }

    /**
     * Who may resume a lobby's game from the history: anyone who may archive it (its creator and
     * current players) plus everyone who ever played in it, since the last player leaving archives it
     */
    canResumeLobby(lobby, userId) {
        return this.canManageLobby(lobby, userId)
            || (lobby.participants ?? []).some(id => id.toString() === userId.toString());
    }

    /**
     * Public lobbies are visible to everyone, private ones to anyone who ever played in them.
     * createdBy and players cover lobbies from before participants were tracked.
     */
    canViewLobby(lobby, userId) {
        return !lobby.isPrivate
            || (lobby.participants ?? []).some(id => id.toString() === userId.toString())
            || this.canManageLobby(lobby, userId);
    }

    /**
     * Lobbies from before owners were tracked: the creator while they are still in the lobby,
     * otherwise the first remaining player
     */
    getOwnerId(lobby) {
        if (lobby.ownerId) return lobby.ownerId.toString();
        const creator = lobby.createdBy?.toString();
        if (lobby.players.some(p => p.userId?.toString() === creator)) return creator;
        return (lobby.players[0]?.userId ?? lobby.createdBy)?.toString();
    }

    /**
     * getOwnerId, but saves a derived owner of an old lobby, so it stays put when players come and go
     */
    async resolveOwnerId(lobby) {
        if (lobby.ownerId) return lobby.ownerId.toString();
        const ownerId = this.getOwnerId(lobby);
        if (ownerId) {
            await Lobby.updateOne({ _id: lobby._id, ownerId: null }, { ownerId });
            lobby.ownerId = ownerId;
        }
        return ownerId;
    }

    /**
     * The next admin: the earliest-joined lobby player still in the game
     * (the admin may have removed someone from the game who is still in the lobby)
     */
    async pickNextOwner(lobby) {
        const game = lobby.gameId && await GamesService.getGameById(lobby.gameId);
        const inGame = (p) => game?.players.some(gp => !gp.hasLeft && gp.userId.toString() === p.userId.toString());
        return lobby.players.find(inGame) ?? lobby.players[0];
    }

    async getLobbyByGameId(gameId) {
        return Lobby.findOne({ gameId });
    }

    canManageLobby(lobby, userId) {
        return lobby.createdBy?.toString() === userId.toString()
            || lobby.players.some(p => p.userId?.toString() === userId.toString());
    }

    async joinLobby(lobbyId, userId, username) {
        return this.queue.run(lobbyId, async () => {
            const lobby = await Lobby.findById(lobbyId);
            if (!lobby) {
                throw new Error('Lobby not found');
            }

            const existingPlayer = lobby.players.find(p => p.userId.toString() === userId.toString());
            if (existingPlayer) {
                return { lobby: this.getLobbyResponse(lobby), playerId: userId };
            }

            // Pin the owner of an old lobby before the joiner changes who it would be derived as
            if (!lobby.ownerId) {
                lobby.ownerId = this.getOwnerId(lobby);
            }

            lobby.players.push({ userId, name: username });
            lobby.playerCount = lobby.players.length;
            if (!lobby.participants.some(id => id.toString() === userId.toString())) {
                lobby.participants.push(userId);
            }

            if (!lobby.gameId || lobby.playerCount === 1) {
                const game = await GamesService.createGame(lobby._id, lobby.players);
                lobby.gameId = game._id;
            } else {
                await GamesService.addPlayerToGame(lobby.gameId, userId, username);
            }

            await lobby.save();

            return { lobby: this.getLobbyResponse(lobby), playerId: userId };
        });
    }

    async leaveLobby(lobbyId, userId) {
        return this.queue.run(lobbyId, async () => {
            console.log(`[LobbiesService] Attempting to leave lobby ${lobbyId} for user ${userId}`);

            const lobby = await Lobby.findById(lobbyId);
            if (!lobby) {
                console.error(`[LobbiesService] Lobby not found: ${lobbyId}`);
                throw new Error('Lobby not found');
            }

            const playerIndex = lobby.players.findIndex(p => p.userId.toString() === userId.toString());
            if (playerIndex === -1) {
                console.log(`[LobbiesService] Player ${userId} not in lobby ${lobbyId}`);
                return; // Player not in lobby
            }
            if (!lobby.ownerId) {
                lobby.ownerId = this.getOwnerId(lobby);
            }
            const wasOwner = this.getOwnerId(lobby) === userId.toString();

            // Remove player from lobby
            lobby.players.splice(playerIndex, 1);
            lobby.playerCount = lobby.players.length;
            console.log(`[LobbiesService] Player removed. New player count: ${lobby.playerCount}`);

            // The last real player leaving a played game (e.g. one phone with temporary players):
            // archive it as it is, so it stays in everyone's history
            if (lobby.playerCount === 0 && lobby.gameId) {
                const game = await GamesService.getGameById(lobby.gameId);
                if (game && GamesService.hasScores(game)) {
                    lobby.archived = true;
                    await lobby.save();
                    console.log(`[LobbiesService] Lobby ${lobbyId} is empty, archived its played game`);
                    return;
                }
            }

            // Remove player from game if game exists
            if (lobby.gameId) {
                console.log(`[LobbiesService] Removing player from game ${lobby.gameId}`);
                await GamesService.removePlayerFromGame(lobby.gameId, userId);
            }

            // If lobby is empty, delete it
            if (lobby.playerCount === 0) {
                console.log(`[LobbiesService] Lobby ${lobbyId} is empty, deleting...`);
                if (lobby.gameId) {
                    await GamesService.deleteGame(lobby.gameId);
                }
                await Lobby.findByIdAndDelete(lobbyId);
                console.log(`[LobbiesService] Lobby ${lobbyId} deleted`);
            } else {
                const newOwner = wasOwner ? await this.pickNextOwner(lobby) : null;
                if (newOwner) {
                    lobby.ownerId = newOwner.userId;
                }
                await lobby.save();
                console.log(`[LobbiesService] Lobby ${lobbyId} updated`);

                if (newOwner && lobby.gameId) {
                    EventService.sendEvent(lobby.gameId.toString(), {
                        type: 'OWNER_CHANGED',
                        ownerId: newOwner.userId.toString(),
                        ownerName: newOwner.name
                    });
                }
            }
        });
    }

    /**
     * Archives played games that nobody touched (lobby or game) for config.game.staleAfterHours,
     * and deletes unplayed ones with their lobby, as when their last player leaves
     */
    async archiveStaleLobbies(now = new Date()) {
        // Documents from before updatedAt existed start counting now, rather than from createdAt
        const noUpdatedAt = { updatedAt: mongoose.trusted({ $exists: false }) };
        await Lobby.updateMany(noUpdatedAt, { $set: { updatedAt: now } }, { timestamps: false });
        await Game.updateMany(noUpdatedAt, { $set: { updatedAt: now } }, { timestamps: false });

        const cutoff = new Date(now.getTime() - config.game.staleAfterHours * 60 * 60 * 1000);
        const isStale = (doc) => !doc || doc.updatedAt < cutoff;
        const candidates = await Lobby.find({
            archived: mongoose.trusted({ $ne: true }),
            updatedAt: mongoose.trusted({ $lt: cutoff })
        }).select('_id');

        for (const { _id } of candidates) {
            await this.queue.run(_id, async () => {
                const lobby = await Lobby.findById(_id);
                if (!lobby || lobby.archived || !isStale(lobby)) {
                    return;
                }
                const game = lobby.gameId && await GamesService.getGameById(lobby.gameId);
                if (!isStale(game)) {
                    return;
                }

                if (game && GamesService.hasScores(game)) {
                    lobby.archived = true;
                    await lobby.save();
                    console.log(`[LobbiesService] Lobby ${_id} untouched since ${lobby.updatedAt.toISOString()}, archived`);
                } else {
                    if (game) {
                        await GamesService.deleteGame(game._id);
                    }
                    await Lobby.findByIdAndDelete(_id);
                    console.log(`[LobbiesService] Unplayed lobby ${_id} untouched since ${lobby.updatedAt.toISOString()}, deleted`);
                }
            });
        }
    }

    async deleteLobby(lobbyId, userId) {
        return this.queue.run(lobbyId, async () => {
            const lobby = await Lobby.findById(lobbyId);
            if (!lobby) {
                throw new Error('Lobby not found');
            }

            if (!this.canManageLobby(lobby, userId)) {
                throw { status: 403, message: 'Only the lobby creator or its players can delete this lobby' };
            }

            if (lobby.gameId) {
                await GamesService.deleteGame(lobby.gameId);
            }

            await Lobby.findByIdAndDelete(lobbyId);
        });
    }

    async archiveLobby(lobbyId, userId) {
        return this.queue.run(lobbyId, async () => {
            const lobby = await Lobby.findById(lobbyId);
            if (!lobby) {
                throw { status: 404, message: 'Lobby not found' };
            }

            if (!this.canManageLobby(lobby, userId)) {
                throw { status: 403, message: 'Only the lobby creator or its players can archive this lobby' };
            }

            lobby.archived = true;
            await lobby.save();
        });
    }

    /**
     * Brings an unfinished game back from the history: unarchives its lobby and puts the user back
     * in it, as the admin if nobody else is left
     */
    async resumeLobby(lobbyId, userId, username) {
        return this.queue.run(lobbyId, async () => {
            const lobby = await Lobby.findById(lobbyId);
            if (!lobby) {
                throw { status: 404, message: 'Lobby not found' };
            }
            if (!this.canResumeLobby(lobby, userId)) {
                throw { status: 403, message: 'Only players of this game can resume it' };
            }

            const game = lobby.gameId && await GamesService.getGameById(lobby.gameId);
            if (!game) {
                throw { status: 404, message: 'Game not found' };
            }
            if (game.isFinished) {
                throw { status: 409, message: 'This game has already ended' };
            }

            // Pin the owner of an old lobby before the players change who it would be derived as
            if (!lobby.ownerId) {
                lobby.ownerId = this.getOwnerId(lobby);
            }

            if (!lobby.players.some(p => p.userId.toString() === userId.toString())) {
                // The admin left with the last player, so whoever brings the game back runs it
                if (lobby.players.length === 0) {
                    lobby.ownerId = userId;
                }
                lobby.players.push({ userId, name: username });
                lobby.playerCount = lobby.players.length;
                if (!lobby.participants.some(id => id.toString() === userId.toString())) {
                    lobby.participants.push(userId);
                }
            }
            await GamesService.addPlayerToGame(lobby.gameId, userId, username);

            lobby.archived = false;
            // Counts as touching the lobby, so the stale check doesn't archive it again at once
            lobby.updatedAt = new Date();
            await lobby.save();

            return {
                lobby: { ...this.getLobbyResponse(lobby), accessCode: lobby.accessCode },
                playerId: userId,
            };
        });
    }

    getLobbyResponse(lobby) {
        return {
            id: lobby._id,
            name: lobby.name,
            playerCount: lobby.playerCount,
            createdAt: lobby.createdAt,
            gameId: lobby.gameId,
            isPrivate: lobby.isPrivate,
        };
    }

    /**
     * Get lobby by access code
     */
    async getLobbyByCode(accessCode) {
        if (typeof accessCode !== 'string') {
            throw new Error('Lobby not found with this code');
        }

        const lobby = await Lobby.findOne({
            accessCode: accessCode.toUpperCase(),
            archived: false
        });

        if (!lobby) {
            throw new Error('Lobby not found with this code');
        }

        return lobby;
    }

    /**
     * Join lobby by access code
     */
    async joinLobbyByCode(accessCode, userId, username) {
        const lobby = await this.getLobbyByCode(accessCode);

        // Use existing join logic
        return this.joinLobby(lobby._id.toString(), userId, username);
    }

    /**
     * Generate a unique 6-character access code
     */
    async generateAccessCode() {
        const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Removed similar chars
        let attempts = 0;
        const maxAttempts = 100;

        while (attempts < maxAttempts) {
            let code = '';
            for (let i = 0; i < 6; i++) {
                code += characters.charAt(crypto.randomInt(characters.length));
            }

            // Check if code already exists
            const exists = await Lobby.findOne({ accessCode: code });
            if (!exists) {
                return code;
            }

            attempts++;
        }

        throw new Error('Could not generate unique access code');
    }
}

module.exports = new LobbiesService();