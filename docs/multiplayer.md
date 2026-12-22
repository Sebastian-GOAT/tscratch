# Multiplayer

TScratch exposes a simple, event-driven multiplayer layer suitable for
lightweight real-time games. The API abstracts sockets into named events:
emit events to the server and listen for events from the server.

Client example

```ts
import { Multiplayer } from 'tscratch';

const connection = new Multiplayer('http://localhost:8080');
connection.on('welcome', (data) => {
    console.log('Server:', data);
});
```

Server example

```ts
import { Server } from 'tscratch/server';

const server = new Server({ port: 8080 });
server.onJoin((client) => {
    server.broadcast('welcome', 'Welcome to our server!', [client]);
});
```

Room features (see API):
- create/join/leave rooms
- per-player state updates and room-wide broadcasts
- server-managed shared room state
- optional room passwords and basic room management helpers

Each connection can be in one room at a time. Creating or joining another room
moves the connection out of its previous room. Calling `leaveRoom()` clears the
client's local room state and invokes its `onRoomLeave` callback.

Shared room state is initialized for each new room through `defaultRoomState`
and can only be updated by the server's `RoomManager`. Clients receive it when
they create or join a room and whenever it changes:

```ts
type GameRoomState = { obstacles: { x: number; y: number }[] };

const rooms = new RoomManager<PlayerState, GameRoomState>({
    server,
    defaultPlayerState: { x: 0, y: 0 },
    allowedPlayerState: ['x', 'y'],
    defaultRoomState: { obstacles: [] }
});

rooms.updateRoomState(roomId, { obstacles: [{ x: 100, y: 80 }] });
```

Clients can read the latest value with `connection.getRoomState()` or observe
the `@tscratch/room_shared_state_update_notification` event using `connection.on`.

The multiplayer system is intentionally small and opinionated to keep it
easy to reason about in classroom settings. For production-scale networking,
consider integrating a dedicated backend.