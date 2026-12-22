import { beforeEach, describe, expect, it, vi } from 'vitest';

const socketState = vi.hoisted(() => {
    const listeners = new Map<string, (data?: unknown) => void>();
    const socket = {
        id: 'client-a',
        on: vi.fn((eventName: string, handler: (data?: unknown) => void) => {
            listeners.set(eventName, handler);
        }),
        emit: vi.fn(),
        disconnect: vi.fn()
    };

    return { socket, listeners };
});

vi.mock('socket.io-client', () => ({
    io: vi.fn(() => socketState.socket)
}));

import Multiplayer from '@main/Multiplayer.ts';
import { events } from '@ctypes/requests.ts';

describe('Multiplayer room lifecycle', () => {
    beforeEach(() => {
        socketState.listeners.clear();
        vi.clearAllMocks();
    });

    it('clears the previous room and signals leave when creating another', () => {
        const multiplayer = new Multiplayer<{ name: string }, { round: number }>('http://localhost');
        const onRoomJoin = vi.fn();
        const onRoomLeave = vi.fn();
        multiplayer.onRoomJoin(onRoomJoin);
        multiplayer.onRoomLeave(onRoomLeave);

        socketState.listeners.get('connect')?.();
        socketState.listeners.get(events.room_join_response)?.({
            status: 'success',
            id: 'old-room',
            players: {
                'client-a': { name: 'me' },
                'client-b': { name: 'other' }
            },
            roomState: { round: 1 }
        });

        socketState.listeners.get(events.room_creation_response)?.({
            status: 'success',
            id: 'new-room',
            playerState: { name: 'me' },
            roomState: { round: 0 }
        });

        expect(multiplayer.roomId).toBe('new-room');
        expect(Array.from(multiplayer.roomClients.keys())).toEqual(['client-a']);
        expect(onRoomLeave).toHaveBeenCalledOnce();
        expect(onRoomJoin).toHaveBeenCalledTimes(2);
    });

    it('clears local state and signals leave when leaving explicitly', () => {
        const multiplayer = new Multiplayer<{ name: string }, { round: number }>('http://localhost');
        const onRoomLeave = vi.fn();
        multiplayer.onRoomLeave(onRoomLeave);

        socketState.listeners.get('connect')?.();
        socketState.listeners.get(events.room_creation_response)?.({
            status: 'success',
            id: 'room-a',
            playerState: { name: 'me' },
            roomState: { round: 1 }
        });

        multiplayer.leaveRoom();

        expect(multiplayer.roomId).toBeNull();
        expect(multiplayer.roomState).toBeNull();
        expect(multiplayer.roomClients.size).toBe(0);
        expect(onRoomLeave).toHaveBeenCalledOnce();

        socketState.listeners.get('disconnect')?.();
        expect(onRoomLeave).toHaveBeenCalledOnce();
    });
});
