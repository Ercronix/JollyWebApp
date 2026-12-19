// models/Game.js - Updated Game Model with pointsHistory
'use strict';

const mongoose = require('mongoose');
const config = require('../config');

const playerSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: 'User'
    },
    totalScore: {
        type: Number,
        default: 0
    },
    currentRoundScore: {
        type: Number,
        default: 0
    },
    hasSubmitted: {
        type: Boolean,
        default: false
    },
    pointsHistory: {
        type: [Number],
        default: []
    },
    isTemporary: {
        type: Boolean,
        default: false
    },
    // Removed by the admin after scoring (real or temporary): kept for their points, scores 0 from then on
    hasLeft: {
        type: Boolean,
        default: false
    }
}, { _id: false });

const gameSchema = new mongoose.Schema({
    lobbyId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: 'Lobby'
    },
    players: [playerSchema],
    currentDealer: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: 'User'
    },
    currentRound: {
        type: Number,
        default: 1
    },
    isFinished: {
        type: Boolean,
        default: false
    },
    winner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    finishedAt: {
        type: Date,
        default: null
    },
    // When each round ended: entry i is the end of round i + 1
    roundEndedAt: {
        type: [Date],
        default: []
    },
    winCondition: {
        type: Number,
        default: config.game.pointsGoal
    }
}, { timestamps: { createdAt: false } }); // updatedAt: when the game was last touched, for auto-archiving

module.exports = mongoose.model('Game', gameSchema);
