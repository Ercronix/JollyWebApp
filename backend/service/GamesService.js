'use strict';

const Game = require('../models/Game');
const EventService = require('./EventService');
const config = require('../config');
const mongoose = require('mongoose');
const OperationQueue = require('../utils/operationQueue');

class GamesService {
    constructor() {
        this.operationQueue = new OperationQueue('GamesService');
        this.POINTS_GOAL = config.game.pointsGoal;
    }

    queueOperation(gameId, operation) {
        return this.operationQueue.run(gameId, operation);
    }

    async createGame(lobbyId, players) {
        const game = new Game({
            lobbyId,
            players: players.map(p => ({
                name: p.name,
                userId: p.userId,
                totalScore: 0,
                currentRoundScore: 0,
                hasSubmitted: false,
                pointsHistory: []
            })),
            currentDealer: players[0]?.userId || null,
            currentRound: 1,
            isFinished: false,
            winner: null,
            winCondition: this.POINTS_GOAL // Initialize with default from config
        });

        await game.save();
        console.log(`[GamesService] Game created: ${game._id}`);
        return game;
    }

    async getGameById(gameId) {
        return Game.findById(gameId);
    }

    /**
     * Whether anything has been scored yet (a finished round, or a submission in the first one)
     */
    hasScores(game) {
        return game.currentRound > 1 || game.players.some(p => p.hasSubmitted);
    }

    async deleteGame(gameId) {
        await Game.findByIdAndDelete(gameId);
        console.log(`[GamesService] Game ${gameId} deleted`);
    }

    async addPlayerToGame(gameId, userId, username) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            const existingPlayer = game.players.find(p => p.userId.toString() === userId.toString());
            if (existingPlayer && !existingPlayer.hasLeft) {
                return game;
            }
            if (existingPlayer) {
                existingPlayer.hasLeft = false;
                existingPlayer.hasSubmitted = false;
                existingPlayer.currentRoundScore = 0;
                await game.save();

                EventService.sendEvent(gameId.toString(), {
                    type: 'PLAYER_JOINED',
                    game: this.getGameResponse(game),
                    player: { userId, name: existingPlayer.name, score: existingPlayer.totalScore }
                });

                console.log(`[GamesService] Player ${username} rejoined game ${gameId}`);
                return game;
            }
            let pointsHistory = [];
            if (game.currentRound >= 0) {
                pointsHistory = Array(game.currentRound - 1).fill(0);
            }

            game.players.push({
                name: username,
                userId,
                totalScore: 0,
                currentRoundScore: 0,
                hasSubmitted: false,
                pointsHistory: pointsHistory
            });

            await game.save();

            EventService.sendEvent(gameId.toString(), {
                type: 'PLAYER_JOINED',
                game: this.getGameResponse(game),
                player: { userId, name: username, score: 0 }
            });

            console.log(`[GamesService] Player ${username} added to game ${gameId}`);
            return game;
        });
    }

    async removePlayerFromGame(gameId, userId) {
        return this.queueOperation(gameId, async () => {
            console.log(`[GamesService] Removing player ${userId} from game ${gameId}`);

            const game = await Game.findById(gameId);
            if (!game) {
                console.error(`[GamesService] Game not found: ${gameId}`);
                throw new Error('Game not found');
            }

            const playerIndex = game.players.findIndex(p => p.userId.toString() === userId.toString());
            if (playerIndex === -1) {
                console.log(`[GamesService] Player ${userId} not in game ${gameId}`);
                return game;
            }

            // Keep players who already scored so they can rejoin without losing their points
            if (game.players[playerIndex].totalScore !== 0) {
                console.log(`[GamesService] Player ${userId} has points, keeping them in game ${gameId}`);
                return game;
            }

            game.players.splice(playerIndex, 1);
            console.log(`[GamesService] Player removed. Remaining players: ${game.players.length}`);

            if (game.players.length > 0 && game.currentDealer.toString() === userId.toString()) {
                game.currentDealer = game.players[0].userId;
                console.log(`[GamesService] Dealer updated to ${game.players[0].name}`);
            }

            await game.save();

            EventService.sendEvent(gameId.toString(), {
                type: 'PLAYER_LEFT',
                game: this.getGameResponse(game),
                userId
            });

            console.log(`[GamesService] Player ${userId} successfully removed from game ${gameId}`);
            return game;
        });
    }

    async submitScore(gameId, playerId, score) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            if (game.isFinished) {
                throw new Error('Game has already ended');
            }

            const player = game.players.find(p => p.userId.toString() === playerId.toString());
            if (!player) {
                throw new Error('Player not found in game');
            }

            if (player.hasSubmitted) {
                throw new Error('Player has already submitted score for this round');
            }

            let expectedRound = game.currentRound - 1;
            if (player.pointsHistory.length !== expectedRound) {
              console.log(`[GamesService] Player ${player.name} tried to submit for old round`);
              throw new Error('Player not in the correct Round');
              
            }
            player.currentRoundScore = score;
            player.hasSubmitted = true;

            await game.save();

            const allPlayersSubmitted = this.allPlayersSubmitted(game);

            EventService.sendEvent(gameId.toString(), {
                type: 'SCORE_SUBMITTED',
                game: this.getGameResponse(game),
                player: {
                    userId: player.userId,
                    name: player.name,
                    score: score
                },
                allPlayersSubmitted
            });

            return { game, player };
        });
    }

    async submitWinCondition(gameId, winCondition) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            if (game.isFinished) {
                throw new Error('Game has already ended');
            }

            // Validate win condition
            if (winCondition < 100 || winCondition > 10000) {
                throw new Error('Win condition must be between 100 and 10000');
            }

            game.winCondition = winCondition;
            await game.save();

            EventService.sendEvent(gameId.toString(), {
                type: 'WIN_CONDITION_SET',
                game: this.getGameResponse(game),
            });

            return { game, winCondition };
        });
    }

    /**
     * Whether userId belongs to a real (non-temporary) player of the game
     */
    isPlayer(game, userId) {
        return game.players.some(p => !p.isTemporary && !p.hasLeft && p.userId.toString() === userId.toString());
    }

    /**
     * Whether the player has points worth keeping when they are removed
     */
    hasPlayed(player) {
        return player.hasSubmitted || player.pointsHistory.some(score => score !== 0);
    }

    /**
     * The first player still playing at or after index, wrapping around
     */
    nextActivePlayer(game, index) {
        for (let i = 0; i < game.players.length; i++) {
            const player = game.players[(index + i) % game.players.length];
            if (!player.hasLeft) {
                return player;
            }
        }
        return null;
    }

    allPlayersSubmitted(game) {
        return game.players.every(p => p.hasSubmitted);
    }

    async nextRound(gameId) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            if (game.isFinished) {
                return { game, message: 'Game has already ended' };
            }

            if (!this.allPlayersSubmitted(game)) {
                throw new Error('Not all players have submitted their scores');
            }

            const endedAt = new Date();
            if (!game.roundEndedAt) {
                game.roundEndedAt = [];
            }
            game.roundEndedAt.push(endedAt);

            // Add current round scores to points history and update total scores
            game.players.forEach(player => {
                if (!player.pointsHistory) {
                    player.pointsHistory = [];
                }
                player.pointsHistory.push(player.currentRoundScore);
                player.totalScore += player.currentRoundScore;
            });

            // Use game.winCondition instead of hardcoded POINTS_GOAL
            const winCondition = game.winCondition || this.POINTS_GOAL;
            const winner = game.players.find(p => p.totalScore >= winCondition);

            if (winner) {
                game.isFinished = true;
                game.winner = winner.userId;
                game.finishedAt = endedAt;

                game.players.forEach(player => {
                    player.currentRoundScore = 0;
                    player.hasSubmitted = false;
                });

                await game.save();

                EventService.sendEvent(gameId.toString(), {
                    type: 'GAME_ENDED',
                    game: this.getGameResponse(game),
                    winner: {
                        userId: winner.userId,
                        name: winner.name,
                        totalScore: winner.totalScore
                    }
                });

                return {
                    game,
                    message: `Game ended! ${winner.name} wins with ${winner.totalScore} points!`
                };
            }

            game.currentRound++;
            game.players.forEach(player => {
                player.currentRoundScore = 0;
                player.hasSubmitted = player.hasLeft;
            });

            const currentDealerIndex = game.players.findIndex(p => p.userId.toString() === game.currentDealer.toString());
            const nextDealer = this.nextActivePlayer(game, currentDealerIndex + 1);
            if (nextDealer) {
                game.currentDealer = nextDealer.userId;
            }

            await game.save();

            EventService.sendEvent(gameId.toString(), {
                type: 'ROUND_STARTED',
                game: this.getGameResponse(game)
            });

            return { game, message: `Round ${game.currentRound} started` };
        });
    }

    async reorderPlayers(gameId, fromIndex, toIndex) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            if (
                fromIndex < 0 || fromIndex >= game.players.length ||
                toIndex < 0 || toIndex >= game.players.length
            ) {
                throw new Error('Invalid player indices');
            }

            const [movedPlayer] = game.players.splice(fromIndex, 1);
            game.players.splice(toIndex, 0, movedPlayer);

            const firstActive = this.nextActivePlayer(game, 0);
            if (firstActive) {
                game.currentDealer = firstActive.userId;
            }

            await game.save();

            EventService.sendEvent(gameId.toString(), {
                type: 'PLAYERS_REORDERED',
                game: this.getGameResponse(game)
            });

            return game;
        });
    }

    async resetRound(gameId) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            if (game.isFinished) {
                throw new Error('Cannot reset round - game has ended');
            }

            game.players.forEach(player => {
                player.currentRoundScore = 0;
                player.hasSubmitted = player.hasLeft;
            });

            await game.save();

            EventService.sendEvent(gameId.toString(), {
                type: 'ROUND_RESET',
                game: this.getGameResponse(game)
            });

            return { game, message: 'Round has been reset' };
        });
    }

    getGameResponse(game) {
        return {
            id: game._id,
            players: game.players.map(p => ({
                name: p.name,
                userId: p.userId,
                totalScore: p.totalScore,
                currentRoundScore: p.currentRoundScore,
                hasSubmitted: p.hasSubmitted,
                pointsHistory: p.pointsHistory || [],
                isTemporary: p.isTemporary || false,
                hasLeft: p.hasLeft || false
            })),
            currentDealer: game.currentDealer,
            currentRound: game.currentRound,
            createdAt: game.createdAt,
            finishedAt: game.finishedAt || null,
            roundEndedAt: game.roundEndedAt || [],
            isFinished: game.isFinished,
            winner: game.winner,
            winCondition: game.winCondition || this.POINTS_GOAL // Include winCondition in response
        };
    }

    /**
     * Corrects a player's score for a past round. With allowCurrentRound (admin corrections),
     * roundIndex may also name the current round, which changes the score the player already
     * submitted for it before the round ends.
     */
    async updateHistoryScore(gameId, playerId, roundIndex, newScore, { allowCurrentRound = false } = {}) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            if (game.isFinished) {
                throw new Error('Game has already ended');
            }

            const player = game.players.find(p => p.userId.toString() === playerId.toString());
            if (!player) {
                throw new Error('Player not found in game');
            }

            const history = player.pointsHistory || [];
            const isCurrentRound = allowCurrentRound && roundIndex === game.currentRound - 1
                && history.length === roundIndex;
            if (!isCurrentRound && roundIndex >= history.length) {
                throw new Error('Invalid round index');
            }

            let oldScore;
            if (isCurrentRound) {
                if (!player.hasSubmitted || player.hasLeft) {
                    throw new Error('Player has not submitted a score this round');
                }
                oldScore = player.currentRoundScore;
                player.currentRoundScore = newScore;
            } else {
                oldScore = player.pointsHistory[roundIndex];
                player.pointsHistory[roundIndex] = newScore;
                player.totalScore += newScore - oldScore;
            }

            await game.save();

            // Send SSE event
            EventService.sendEvent(gameId.toString(), {
                type: 'HISTORY_SCORE_UPDATED',
                game: this.getGameResponse(game),
                player: {
                    userId: player.userId,
                    name: player.name,
                    roundIndex,
                    oldScore,
                    newScore
                }
            });

            console.log(`[GamesService] Updated history score for player ${player.name} round ${roundIndex + 1}: ${oldScore} -> ${newScore}`);
            return game;
        });
    }

    async addTemporaryPlayer(gameId, playerName) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            if (game.isFinished) {
                throw new Error('Cannot add players to a finished game');
            }

            // Check if player name already exists in this game (case-insensitive)
            const existingPlayer = game.players.find(
                p => p.name.toLowerCase() === playerName.toLowerCase()
            );

            // A removed temporary player added again comes back with their scores
            if (existingPlayer && existingPlayer.isTemporary && existingPlayer.hasLeft) {
                existingPlayer.hasLeft = false;
                existingPlayer.hasSubmitted = false;
                existingPlayer.currentRoundScore = 0;
                await game.save();

                EventService.sendEvent(gameId.toString(), {
                    type: 'PLAYER_JOINED',
                    game: this.getGameResponse(game),
                    player: {
                        userId: existingPlayer.userId.toString(),
                        name: existingPlayer.name,
                        totalScore: existingPlayer.totalScore,
                        isTemporary: true
                    }
                });

                return game;
            }

            if (existingPlayer) {
                // Provide a more helpful error message
                if (existingPlayer.isTemporary) {
                    throw new Error(`A temporary player named "${playerName}" already exists in this game. Please use a different name.`);
                } else {
                    throw new Error(`A player named "${playerName}" is already in this game. Please use a different name.`);
                }
            }

            // Generate a real MongoDB ObjectId for the temporary player
            const tempUserId = new mongoose.Types.ObjectId();

            // Create points history array to match current round
            let pointsHistory = [];
            if (game.currentRound > 1) {
                pointsHistory = Array(game.currentRound - 1).fill(0);
            }

            // Add the new player
            game.players.push({
                name: playerName,
                userId: tempUserId,
                totalScore: 0,
                currentRoundScore: 0,
                hasSubmitted: false,
                pointsHistory: pointsHistory,
                isTemporary: true
            });

            await game.save();

            EventService.sendEvent(gameId.toString(), {
                type: 'PLAYER_JOINED',
                game: this.getGameResponse(game),
                player: {
                    userId: tempUserId.toString(),
                    name: playerName,
                    totalScore: 0,
                    isTemporary: true
                }
            });

            console.log(`[GamesService] Temporary player "${playerName}" added to game ${gameId} with ObjectId ${tempUserId}`);
            return game;
        });
    }

    async removePlayer(gameId, playerId) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            const playerIndex = game.players.findIndex(
                p => p.userId.toString() === playerId.toString()
            );

            if (playerIndex === -1 || game.players[playerIndex].hasLeft) {
                throw new Error('Player not found in game');
            }

            const removedPlayer = game.players[playerIndex];
            if (this.hasPlayed(removedPlayer)) {
                // Keep the scores of anyone who played, real or temporary (e.g. someone who had to go),
                // so they stay in the chart and the history; a score submitted this round still counts
                removedPlayer.hasLeft = true;
                removedPlayer.hasSubmitted = true;
            } else {
                game.players.splice(playerIndex, 1);
            }

            if (game.currentDealer.toString() === playerId.toString()) {
                const nextDealer = this.nextActivePlayer(game, removedPlayer.hasLeft ? playerIndex + 1 : playerIndex);
                if (nextDealer) {
                    game.currentDealer = nextDealer.userId;
                }
            }

            await game.save();

            EventService.sendEvent(gameId.toString(), {
                type: 'PLAYER_REMOVED',
                game: this.getGameResponse(game),
                playerId: playerId,
                playerName: removedPlayer.name
            });

            console.log(`[GamesService] Player ${removedPlayer.name} removed from game ${gameId}`);
            return game;
        });
    }

    async submitScoreForPlayer(gameId, playerId, score) {
        return this.queueOperation(gameId, async () => {
            const game = await Game.findById(gameId);
            if (!game) {
                throw new Error('Game not found');
            }

            if (game.isFinished) {
                throw new Error('Game has already ended');
            }

            const player = game.players.find(
                p => p.userId.toString() === playerId.toString()
            );

            if (!player) {
                throw new Error('Player not found in game');
            }

            if (player.hasSubmitted) {
                throw new Error('Player has already submitted score for this round');
            }

            let expectedRound = game.currentRound - 1;
            if (player.pointsHistory.length !== expectedRound) {
                console.log(`[GamesService] Player ${player.name} tried to submit for wrong round`);
                throw new Error('Player not in the correct round');
            }

            player.currentRoundScore = score;
            player.hasSubmitted = true;

            await game.save();

            const allPlayersSubmitted = this.allPlayersSubmitted(game);

            EventService.sendEvent(gameId.toString(), {
                type: 'SCORE_SUBMITTED',
                game: this.getGameResponse(game),
                player: {
                    userId: player.userId,
                    name: player.name,
                    score: score
                },
                allPlayersSubmitted
            });

            console.log(`[GamesService] Score ${score} submitted for player ${player.name} by admin`);
            return { game, player };
        });
    }

    shutdown() {
        return this.operationQueue.settled();
    }
}

module.exports = new GamesService();
