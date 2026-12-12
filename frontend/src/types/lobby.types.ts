export interface Lobby {
    id: string;
    name: string;
    playerCount: number;
    createdAt: string;
    gameId?: string;
    archived?: boolean;
    isPrivate?: boolean;
    accessCode?: string;
    // History only: whether the user played in this lobby and so may resume its game
    canResume?: boolean;
}

export interface JoinLobbyResponse {
    lobby: Lobby;
    playerId: string;
}