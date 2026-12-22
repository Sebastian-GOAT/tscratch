import { io, Socket } from 'socket.io-client';
import { events, type RoomJoinRequest, type RoomCreationRequest, type RoomPlayerStateUpdateRequest, type RoomCreationNotification, type RoomDisconnectNotification, type RoomJoinNotification, type RoomJoinResponse, type RoomPlayerStateUpdateNotification, type RoomSharedStateUpdateNotification } from '@ctypes/requests.ts';

export default class Multiplayer<PlayerState extends object = {}, RoomState extends object = {}> {

    private socket: Socket;
    public roomClients: Map<string, PlayerState> = new Map;
    public roomState: RoomState | null = null;
    public id: string | null = null;
    public roomId: string | null = null;
    private onRoomJoinFunc: (() => void) | null = null;
    private onRoomLeaveFunc: (() => void) | null = null;

    private clearRoomState(notifyLeave = false) {
        const wasInRoom = this.roomId !== null;

        this.roomId = null;
        this.roomState = null;
        this.roomClients.clear();

        if (notifyLeave && wasInRoom && this.onRoomLeaveFunc)
            this.onRoomLeaveFunc();
    }

    public disconnect() {
        this.socket.disconnect();
    }

    // Methods

    public emit<T = unknown>(eventName: string, data?: T) {
        this.socket.emit(eventName, data ?? null);
    }

    public on<T = unknown>(eventName: string, callback: (data: T) => void) {
        this.socket.on(eventName, callback);
    }

    // Rooms

    public createRoom(playerState?: Partial<PlayerState>, password?: string) {
        this.emit<RoomCreationRequest<PlayerState>>(events.room_creation_request, {
            password: password ?? null,
            customPlayerState: playerState ?? {}
        });
    }

    public joinRoom(id: string, playerState?: Partial<PlayerState>, password?: string) {
        this.emit<RoomJoinRequest<PlayerState>>(events.room_join_request, {
            customPlayerState: playerState ?? {},
            password: password ?? null,
            id
        });
    }

    public leaveRoom() {
        if (!this.roomId) throw new Error('The multiplayer connection has not been initialized');

        this.emit(events.room_disconnect_request, null);
        this.clearRoomState(true);
    }

    public updatePlayerState(playerState: Partial<PlayerState>) {
        if (!this.roomId || !this.id) throw new Error('The multiplayer connection has not been initialized');

        const existing = this.roomClients.get(this.id) ?? {} as PlayerState;
        this.roomClients.set(this.id, { ...existing, ...playerState });

        this.emit<RoomPlayerStateUpdateRequest<PlayerState>>(events.room_state_update_request, {
            newPlayerState: playerState
        });
    }

    public onRoomJoin(callback: () => void) {
        this.onRoomJoinFunc = callback;
    }

    public onRoomLeave(callback: () => void) {
        this.onRoomLeaveFunc = callback;
    }

    // Player state getter
    public getRoomPlayerState() {
        if (!this.id || !this.roomId) throw new Error('The multiplayer connection has not been initialized');

        return this.roomClients.get(this.id) ?? {} as PlayerState;
    }

    public getRoomState() {
        if (!this.roomId || this.roomState === null) throw new Error('The multiplayer connection has not joined a room');

        return this.roomState;
    }

    constructor(serverURL: string) {
        this.socket = io(serverURL);
        this.socket.on('connect', () => this.id = this.socket.id ?? null);

        // Room server response handlers

        // Creation
        this.on<RoomCreationNotification<PlayerState, RoomState>>(events.room_creation_response, data => {
            if (data.status === 'fail' || !this.id) throw new Error('Failed to create a new room.');

            this.clearRoomState(this.roomId !== null && this.roomId !== data.id);
            this.roomId = data.id;
            this.roomClients.set(this.id, data.playerState);
            this.roomState = data.roomState;

            // Run the custom onRoomJoin function
            if (this.onRoomJoinFunc) this.onRoomJoinFunc();
        });

        // Join
        this.on<RoomJoinResponse<PlayerState, RoomState>>(events.room_join_response, data => {
            if (data.status === 'fail') throw new Error('Couldn\'t join the room. Error: ' + data.message);

            this.clearRoomState(this.roomId !== null && this.roomId !== data.id);
            
            for (const [clientId, playerState] of Object.entries(data.players))
                this.roomClients.set(clientId, playerState);

            this.roomId = data.id;
            this.roomState = data.roomState;

            // Run the custom onRoomJoin function
            if (this.onRoomJoinFunc) this.onRoomJoinFunc();
        });

        // Other player joins
        this.on<RoomJoinNotification<PlayerState>>(events.room_join_notification, data => {
            this.roomClients.set(data.id, data.playerState);
        });

        // Disconnect
        this.socket.on('disconnect', () => {
            this.id = null;
            this.clearRoomState(true);
        });

        // Other player disconnects
        this.on<RoomDisconnectNotification>(events.room_disconnect_notification, data => {
            this.roomClients.delete(data.id);
        });

        // Other player updates their state
        this.on<RoomPlayerStateUpdateNotification<PlayerState>>(events.room_state_update_notification, data => {
            this.roomClients.set(data.id, data.playerState);
        });

        this.on<RoomSharedStateUpdateNotification<RoomState>>(events.room_shared_state_update_notification, data => {
            this.roomState = data.roomState;
        });
    }
}