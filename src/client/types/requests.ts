import type { Key } from '@main/saver/Saver.ts';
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
    server_save_request: '@tscratch/server_save_request',
    server_save_notification: '@tscratch/server_save_notification',
    server_load_request: '@tscratch/server_load_request',
    server_load_notification: '@tscratch/server_load_notification'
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

export type ServerSaveRequest<SaverSchema> = {
    key: Key;
    data: SaverSchema;
};

export type ServerLoadRequest = {
    key: Key;
};

// Notifications

export type RoomCreationNotification<PlayerState> = {
    status: ResponseStatus;
    id: string;
    playerState: PlayerState;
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

export type RoomJoinResponse<PlayerState> = {
    status: ResponseStatus;
    players: Record<string, PlayerState>;
    id: string;
    message?: string;
};

export type ServerSaveNotification = {
    status: ResponseStatus;
};

export type ServerLoadNotification<SaverSchema> = {
    status: ResponseStatus;
    data: SaverSchema | null;
};