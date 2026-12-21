import type { ResponseStatus } from '@server/RoomManager.ts';

export const events = {
    room_creation_request: '@tscratch/room_creation_request',
    room_creation_response: '@tscratch/room_creation_response',
    room_join_request: '@tscratch/room_join_request',
    room_join_response: '@tscratch/room_join_response',
    room_join_notification: '@tscratch/room_join_notification',
    room_disconnect_request: '@tscratch/room_disconnect_request',
    room_disconnect_notification: '@tscratch/room_disconnect_notification',
    room_state_update_request: '@tscratch/room_state_update_request',
    room_state_update_notification: '@tscratch/room_state_update_notification',
    room_shared_state_update_notification: '@tscratch/room_shared_state_update_notification'
} as const;

// Requests

export type RoomCreationRequest<PlayerState> = {
    password: string | null;
    customPlayerState: Partial<PlayerState>;
};

export type RoomJoinRequest<PlayerState> = {
    password: string | null;
    id: string;
    customPlayerState: Partial<PlayerState>
};

export type RoomPlayerStateUpdateRequest<PlayerState> = {
    newPlayerState: Partial<PlayerState>
};

// Notifications

export type RoomCreationNotification<PlayerState, RoomState extends object = {}> = {
    status: ResponseStatus;
    id: string;
    playerState: PlayerState;
    roomState: RoomState;
}

export type RoomJoinNotification<PlayerState> = {
    id: string;
    playerState: PlayerState
};

export type RoomDisconnectNotification = {
    id: string;
};

export type RoomPlayerStateUpdateNotification<PlayerState> = {
    id: string;
    playerState: PlayerState;
};

export type RoomSharedStateUpdateNotification<RoomState> = {
    roomState: RoomState;
};

export type RoomJoinResponse<PlayerState, RoomState extends object = {}> = {
    status: ResponseStatus;
    players: Record<string, PlayerState>;
    id: string;
    roomState: RoomState;
    message?: string;
};