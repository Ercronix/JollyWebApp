export interface Player {
    name: string;
    userId: string;
    totalScore: number;
    currentRoundScore: number;
    hasSubmitted: boolean;
    pointsHistory?: number[];
    createdAt: string;
    isTemporary?: boolean;
    // Removed by the admin after scoring: kept for their points, no longer plays
    hasLeft?: boolean;
}

export interface Game {
    winCondition: number;
    id: string;
    players: Player[];
    currentDealer: string;
    currentRound: number;
    createdAt: string;
    finishedAt?: string | null;
    roundEndedAt?: string[]; // when each round ended; entry i is the end of round i + 1
    isFinished: boolean;
    winner: string | null;
    ownerId?: string; // the lobby admin; only in GET /api/games/:id responses
    lobbyPlayerIds?: string[]; // real players in the lobby (not temporary ones); same as ownerId
    archived?: boolean; // whether the lobby was archived; same as ownerId
}

export interface SubmitScoreResponse {
    game: Game;
    player: Player;
}

export interface NextRoundResponse {
    game: Game;
    message: string;
}

export interface SubmitWinConditionResponse {
    game: Game;
    message: string;
}

export type GameEventType =
    | 'CONNECTED'
    | 'ROUND_STARTED'
    | 'ROUND_RESET'
    | 'SCORE_SUBMITTED'
    | 'PLAYER_JOINED'
    | 'PLAYERS_REORDERED'
    | 'PLAYER_LEFT'
    | 'GAME_ENDED'
    | 'GAME_RESUMED'
    | 'WIN_CONDITION_SET'
    | 'HISTORY_SCORE_UPDATED'
    | 'PLAYER_REMOVED'
    | 'OWNER_CHANGED';

export interface GameEvent {
    type: GameEventType;
    game?: Game;
    gameId?: string;
    player?: {
        userId: string;
        name: string;
        score: number;
    };
    winner?: {
        userId: string;
        name: string;
        totalScore: number;
    };
    allPlayersSubmitted?: boolean;
    ownerId?: string;
    ownerName?: string;
}