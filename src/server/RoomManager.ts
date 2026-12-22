import type { Socket } from 'socket.io';
import type Server from './server.ts';
import { events, type RoomCreationNotification, type RoomCreationRequest, type RoomJoinNotification, type RoomJoinRequest, type RoomJoinResponse, type RoomPlayerStateUpdateNotification, type RoomPlayerStateUpdateRequest, type RoomSharedStateUpdateNotification } from '@ctypes/requests.ts';

const messages = {
    fullRoom: '@tscratch/room_full',
    incorrectPassword: '@tscratch/room_invalid_auth',
    notFound: '@tscratch/room_not_found'
} as const;
export type Message = (typeof messages)[keyof typeof messages];

export type ResponseStatus = 'success' | 'fail';

type Room<PlayerState, RoomState extends object = {}> = {
    password: string | null;
    clients: Map<string, PlayerState>;
    state: RoomState;
};

export default class RoomManager<PlayerState, RoomState extends object = {}> {

    private server: Server;
    private defaultPlayerState: PlayerState;
    private defaultRoomState: RoomState;
    private allowedPlayerState: (keyof PlayerState)[];
    private blacklist: Map<string, string | null> = new Map;
    private canJoin: Map<string, boolean> = new Map;
    private onLeaveFunc: ((client: Socket, room: Room<PlayerState, RoomState>) => void) | null = null;
    private onJoinFunc: ((client: Socket, room: Room<PlayerState, RoomState>) => void) | null = null;
    private onPlayerStateUpdateFunc: ((client: Socket, playerState: PlayerState) => void) | null = null;
    public rooms: Map<string, Room<PlayerState, RoomState>> = new Map;

    // Custom functions
    public onJoin(callback: (client: Socket, room: Room<PlayerState, RoomState>) => void) {
        this.onJoinFunc = callback;
    }

    public onLeave(callback: (client: Socket, room: Room<PlayerState, RoomState>) => void) {
        this.onLeaveFunc = callback;
    }

    public onPlayerStateUpdate(callback: (client: Socket, playerState: PlayerState) => void) {
        this.onPlayerStateUpdateFunc = callback;
    }

    // Room finding helper
    public getRoomByClient(client: Socket) {
        return Array
            .from(this.rooms.entries())
            .find(entry => entry[1].clients.has(client.id))!;
    }

    // Get all the clients inside the room except one
    private getRoomClientsExcluding(room: Room<PlayerState, RoomState>, excludeClientId?: string): Socket[] {
        const clients: Socket[] = [];

        for (const id of room.clients.keys()) {
            if (id === excludeClientId) continue;
            const client = Array.from(this.server.clients).find(c => c.id === id);
            if (client) clients.push(client);
        }

        return clients;
    }

    // Sanitize a partial update: only return the allowed keys present in the input
    private getSanitizedPartial(partialState: Partial<PlayerState> | undefined)  {
        const sanitizedPartial: Partial<PlayerState> = {};

        if (partialState && typeof partialState === 'object')
            for (const key of this.allowedPlayerState)
                if (key in partialState)
                    sanitizedPartial[key] = partialState[key];

        return sanitizedPartial;
    }

    // Sanitize custom state against allowed keys
    private getSanitizedPlayerState(customPlayerState: Partial<PlayerState>) {

        const sanitizedPartialState = this.getSanitizedPartial(customPlayerState);

        // Merge order: defaults -> sanitized allowed custom values
        return {
            ...this.defaultPlayerState,
            ...sanitizedPartialState
        };
    }

    private removeClientFromRoom(client: Socket, roomId: string, room: Room<PlayerState, RoomState>) {
        if (!room.clients.delete(client.id)) return;

        if (room.clients.size === 0) {
            this.rooms.delete(roomId);
            this.canJoin.delete(roomId);
        } else {
            const otherRoomClients = this.getRoomClientsExcluding(room, client.id);
            this.server.broadcast<{ id: string }>(
                events.room_disconnect_notification,
                { id: client.id },
                otherRoomClients
            );
        }

        if (this.onLeaveFunc) this.onLeaveFunc(client, room);
    }

    private removeClientFromRooms(client: Socket, exceptRoomId?: string) {
        for (const [roomId, room] of this.rooms) {
            if (roomId === exceptRoomId || !room.clients.has(client.id)) continue;
            this.removeClientFromRoom(client, roomId, room);
        }
    }

    // Handles a disconnect or explicit leave
    private disconnectRequest(client: Socket) {
        this.removeClientFromRooms(client);
    }

    // Update player state
    public updatePlayerState(clientId: string, state: Partial<PlayerState>, except = false) {

            // Find the room the client is in
            const entry = Array.from(this.rooms.entries()).find(([id, room]) => room.clients.has(clientId));
            if (!entry) return;

            const [roomId, room] = entry;

            // Merge with existing state and persist
            const prev = room.clients.get(clientId) as PlayerState | undefined;
            const updatedState: PlayerState = { ...(prev ?? this.defaultPlayerState), ...state };
            room.clients.set(clientId, updatedState);

            // Notify other clients in the room about the state update
            const allRoomClients = this.getRoomClientsExcluding(room);
            const otherRoomClients = this.getRoomClientsExcluding(room, clientId);
            const clients = except ? otherRoomClients : allRoomClients;

            this.server.broadcast<RoomPlayerStateUpdateNotification<PlayerState>>(events.room_state_update_notification, {
                playerState: updatedState,
                id: clientId
            }, clients);

            return updatedState;
    }

    public updateRoomState(roomId: string, state: Partial<RoomState>) {
        const room = this.rooms.get(roomId);
        if (!room) return;

        room.state = { ...room.state, ...state };

        this.server.broadcast<RoomSharedStateUpdateNotification<RoomState>>(
            events.room_shared_state_update_notification,
            { roomState: room.state },
            this.getRoomClientsExcluding(room)
        );

        return room.state;
    }

    // Enable/disable joining
    public enableJoining(roomId: string) {
        this.canJoin.set(roomId, true);
    }

    public disableJoining(roomId: string) {
        this.canJoin.set(roomId, false);
    }

    // Kick
    public kick(clientId: string) {

        const room = Array
            .from(this.rooms.values())
            .find(room => room.clients.has(clientId));

        if (!room) return;

        room.clients.delete(clientId);
    }

    // Ban
    public ban(clientId: string, roomId?: string) {
        this.kick(clientId);
        this.blacklist.set(clientId, roomId ?? null);
    }

    // Handle client room requests
    constructor(options: { server: Server; defaultPlayerState: PlayerState; allowedPlayerState: (keyof PlayerState)[]; defaultRoomState: RoomState; }) {
        this.server = options.server;
        this.defaultPlayerState = options.defaultPlayerState;
        this.allowedPlayerState = options.allowedPlayerState;
        this.defaultRoomState = options.defaultRoomState;

        // Handle creation requests
        this.server.on<RoomCreationRequest<PlayerState>>(events.room_creation_request, (data, client) => {

            let id: string;

            do {
                id = Math.random().toString(36).substring(2, 10).padEnd(8, '0');
            } while (this.rooms.has(id))

            // Sanitize player state
            const sanitizedPlayerState = this.getSanitizedPlayerState(data.customPlayerState);

            // Create the room
            const newRoom: Room<PlayerState, RoomState> = {
                password: data.password,
                clients: new Map([[ client.id, sanitizedPlayerState ]]),
                state: { ...this.defaultRoomState }
            };

            this.removeClientFromRooms(client);
            this.rooms.set(id, newRoom);
            this.canJoin.set(id, true);

            // Send room ID, confirmation, and player state
            this.server.broadcast<RoomCreationNotification<PlayerState, RoomState>>(
                events.room_creation_response,
                {
                    id,
                    status: 'success',
                    playerState: sanitizedPlayerState,
                    roomState: newRoom.state
                },
                [client]
            );

            // Run the custom onJoin function
            if (this.onJoinFunc) this.onJoinFunc(client, newRoom);
        });

        // Handle join requests
        this.server.on<RoomJoinRequest<PlayerState>>(events.room_join_request, (data, client) => {

            const canJoin = this.canJoin.get(data.id);
            if (!canJoin) return;

            // Check blacklist
            const bannedPlayerRoom = this.blacklist.get(client.id);
            if (bannedPlayerRoom !== undefined) {
                if (!bannedPlayerRoom) return; // Banned everywhere
                if (bannedPlayerRoom === data.id) return;
            }

            // Find the room
            const room = this.rooms.get(data.id);
            if (!room) {
                this.server.broadcast<{ status: ResponseStatus; message: Message }>(events.room_join_response, {
                    status: 'fail',
                    message: messages.notFound
                }, [client]);
                return;
            }

            // Check the password
            if (room.password !== data.password) {
                this.server.broadcast<{ status: ResponseStatus; message: Message }>(events.room_join_response, {
                    status: 'fail',
                    message: messages.incorrectPassword
                }, [client]);
                return;
            }

            const sanitizedPlayerState = this.getSanitizedPlayerState(data.customPlayerState);
            const wasAlreadyInRoom = room.clients.has(client.id);

            this.removeClientFromRooms(client, data.id);
            room.clients.set(client.id, {
                ...sanitizedPlayerState
            });

            // Send confirmation
            this.server.broadcast<RoomJoinResponse<PlayerState, RoomState>>(
                events.room_join_response,
                {
                    status: 'success',
                    players: Object.fromEntries(room.clients),
                    id: data.id,
                    roomState: room.state
                },
                [client]
            );

            if (!wasAlreadyInRoom) {
                // Notify everyone else that the user joined
                const otherRoomClients = this.getRoomClientsExcluding(room, client.id);

                this.server.broadcast<RoomJoinNotification<PlayerState>>(events.room_join_notification, {
                    playerState: sanitizedPlayerState,
                    id: client.id
                }, otherRoomClients);

                // Run the custom onJoin function
                if (this.onJoinFunc) this.onJoinFunc(client, room);
            }
        });

        // Handle disconnects
        this.server.onLeave(client => {
            this.disconnectRequest(client);
        });

        this.server.on(events.room_disconnect_request, (_, client) => {
            this.disconnectRequest(client);
        });

        // Handle player state updates
        this.server.on<RoomPlayerStateUpdateRequest<PlayerState>>(events.room_state_update_request, (data, client) => {

            // Sanitize input player state
            const sanitizedPartial = this.getSanitizedPartial(data.newPlayerState as Partial<PlayerState> | undefined);

            const updatedState = this.updatePlayerState(client.id, sanitizedPartial, true)!;

            // Run the custom onPlayerStateUpdate function
            if (this.onPlayerStateUpdateFunc) this.onPlayerStateUpdateFunc(client, updatedState);
        });
    }
}