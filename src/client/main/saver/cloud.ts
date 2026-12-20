import { events, type ServerLoadNotification, type ServerLoadRequest, type ServerSaveNotification, type ServerSaveRequest } from '@ctypes/requests.ts';
import Saver, { type Key } from './Saver.ts';
import Multiplayer from '@main/Multiplayer.ts';

export default class CloudSaver<State extends object = {}> extends Saver<State> {

    private connection: Multiplayer;

    public override async save(state: State, key: Key): Promise<void> {
        const res = await this.connection.emitWithAck<
            ServerSaveNotification,
            ServerSaveRequest<State>
        >(events.server_save_request, { key, data: state });

        if (res.status !== 'success') {
            throw new Error(`Save failed for "${String(key)}"`);
        }
    }

    public override async load(key: Key): Promise<State | null> {
        const res = await this.connection.emitWithAck<
            ServerLoadNotification<State>,
            ServerLoadRequest
        >(events.server_load_request, { key });

        return res.status === 'success' ? (res.data ?? null) : null;
    }

    constructor(connection: Multiplayer) {
        super();
        this.connection = connection;
    }
}

const saver = new CloudSaver<{
    level: number;
    health: number;
    username: string;
}>(new Multiplayer('http://localhost:3000'));

saver.save({
    username: 'guest',
    health: 100,
    level: 1
}, 'myKey');

const shit = saver.load('myKey');