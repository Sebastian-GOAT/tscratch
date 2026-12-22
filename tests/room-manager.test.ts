import { describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io';
import { events } from '@ctypes/requests.ts';
import type Server from '@server/server.ts';
import RoomManager from '@server/RoomManager.ts';

function createManager(clients: Socket[]) {
    const handlers = new Map<string, (data: unknown, client: Socket) => void>();
    const broadcast = vi.fn();
    const server = {
        clients: new Set(clients),
        broadcast,
        on: vi.fn((eventName: string, callback: (data: unknown, client: Socket) => void) => {
            handlers.set(eventName, callback);
        }),
        onLeave: vi.fn()
    } as unknown as Server;
    const rooms = new RoomManager({
        server,
        defaultPlayerState: { score: 0 },
        allowedPlayerState: ['score'],
        defaultRoomState: {}
    });

    return { rooms, broadcast, handlers };
}

describe('RoomManager', () => {
    it('sends player state updates only to clients in that room', () => {
        const clientA = { id: 'a' } as Socket;
        const clientB = { id: 'b' } as Socket;
        const clientC = { id: 'c' } as Socket;
        const { rooms, broadcast } = createManager([clientA, clientB, clientC]);

        rooms.rooms.set('room-a', {
            password: null,
            clients: new Map([
                ['a', { score: 0 }],
                ['b', { score: 0 }]
            ]),
            state: {}
        });
        rooms.rooms.set('room-b', {
            password: null,
            clients: new Map([['c', { score: 0 }]]),
            state: {}
        });

        rooms.updatePlayerState('a', { score: 1 });

        expect(broadcast).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ id: 'a', playerState: { score: 1 } }),
            [clientA, clientB]
        );
    });

    it('excludes the updated client when requested', () => {
        const clientA = { id: 'a' } as Socket;
        const clientB = { id: 'b' } as Socket;
        const { rooms, broadcast } = createManager([clientA, clientB]);

        rooms.rooms.set('room-a', {
            password: null,
            clients: new Map([
                ['a', { score: 0 }],
                ['b', { score: 0 }]
            ]),
            state: {}
        });

        rooms.updatePlayerState('a', { score: 1 }, true);

        expect(broadcast).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ id: 'a', playerState: { score: 1 } }),
            [clientB]
        );
    });

    it('moves a client out of its old room when creating a room', () => {
        const clientA = { id: 'a' } as Socket;
        const clientB = { id: 'b' } as Socket;
        const { rooms, broadcast, handlers } = createManager([clientA, clientB]);

        rooms.rooms.set('old-room', {
            password: null,
            clients: new Map([
                ['a', { score: 0 }],
                ['b', { score: 0 }]
            ]),
            state: {}
        });

        handlers.get(events.room_creation_request)?.({
            password: null,
            customPlayerState: {}
        }, clientA);

        expect(rooms.rooms.get('old-room')?.clients.has('a')).toBe(false);
        expect(
            Array.from(rooms.rooms.values()).filter(room => room.clients.has('a'))
        ).toHaveLength(1);
        expect(broadcast).toHaveBeenCalledWith(
            events.room_disconnect_notification,
            { id: 'a' },
            [clientB]
        );
    });

    it('removes a client from its room on explicit leave', () => {
        const clientA = { id: 'a' } as Socket;
        const clientB = { id: 'b' } as Socket;
        const { rooms, broadcast, handlers } = createManager([clientA, clientB]);

        rooms.rooms.set('room-a', {
            password: null,
            clients: new Map([
                ['a', { score: 0 }],
                ['b', { score: 0 }]
            ]),
            state: {}
        });

        handlers.get(events.room_disconnect_request)?.(null, clientA);

        expect(rooms.rooms.get('room-a')?.clients.has('a')).toBe(false);
        expect(broadcast).toHaveBeenCalledWith(
            events.room_disconnect_notification,
            { id: 'a' },
            [clientB]
        );
    });
});
