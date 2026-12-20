import { Socket as Client, Server as SocketIOServer } from 'socket.io';
import { createServer } from 'node:http';
import { JSONFilePreset } from 'lowdb/node';
import type { Low } from 'lowdb';
import type { Key } from '@main/saver/Saver.ts';
import { events, type ServerLoadNotification, type ServerLoadRequest, type ServerSaveNotification, type ServerSaveRequest } from '@ctypes/requests.ts';

interface ServerOptions {
    port: number;
    host?: string;
    corsOrigin?: string;
    saving?: {
        databaseURL: string;
    };
}

interface DatabaseSchema<SaverSchema> {
    users: Record<string, SaverSchema>;
}

type DataEventHandler<T> = (data: T, client: Client) => void;
type ClientEventHandler = (client: Client) => void;

export default class Server<SaverSchema extends object = {}> {

    private lastTick = performance.now();
    private loopFunc: ((dt: number) => void) | null = null;
    private interval: NodeJS.Timeout;
    public maxFPS: number = 60;

    public readonly port: number;
    public readonly host: string;
    public readonly corsOrigin: string;
    public readonly clients: Set<Client> = new Set();
    private io: SocketIOServer;
    private saving: ServerOptions['saving'];
    private saverDB: Low<DatabaseSchema<SaverSchema>> | null = null;
    private writeQueue: Promise<void> = Promise.resolve();

    private joinHandlers = new Set<ClientEventHandler>();
    private leaveHandlers = new Set<ClientEventHandler>();
    private dataHandlers = new Map<string, Set<DataEventHandler<any>>>();
    private listenersBound = false;

    constructor(options: ServerOptions) {
        this.port = options.port;
        this.host = options.host ?? '127.0.0.1';
        this.corsOrigin = options.corsOrigin ?? '*';
        this.saving = options.saving;

        const httpServer = createServer();
        this.io = new SocketIOServer(httpServer, { cors: { origin: this.corsOrigin } });
        httpServer.listen(this.port, this.host);

        this.io.on('connection', (client: Client) => {
            this.clients.add(client);
            client.on('disconnect', () => this.clients.delete(client));

            // Save
            client.on(
                events.server_save_request,
                async (data: ServerSaveRequest<SaverSchema>, ack?: (res: ServerSaveNotification) => void) => {
                    const success = await this.save(data.key, data.data);
                    ack?.({ status: success ? 'success' : 'fail' });
                }
            );

            // Load
            client.on(
                events.server_load_request,
                async (data: ServerLoadRequest, ack?: (res: ServerLoadNotification<SaverSchema>) => void) => {
                    try {
                        const state = await this.load(data.key);
                        ack?.({ status: 'success', data: state });
                    } catch (err) {
                        console.error('Saver read failed:', err);
                        ack?.({ status: 'fail', data: null });
                    }
                }
            );
        });

        // Loop
        this.interval = setInterval(() => {
            const now = performance.now();
            const dt = (now - this.lastTick) / 1000;
            this.lastTick = now;

            if (this.loopFunc) this.loopFunc(dt);
        }, 1000 / this.maxFPS);
    }

    // Saver

    public async setupSaver() {
        if (!this.saving) return;

        this.saverDB = await JSONFilePreset<DatabaseSchema<SaverSchema>>(this.saving.databaseURL, {
            users: {}
        });
    }

    private isSafeKey(key: string): boolean {
        return typeof key === 'string' && key.length > 0 && !['__proto__', 'constructor', 'prototype'].includes(key);
    }

    private enqueue<T>(task: () => Promise<T>): Promise<T> {
        const run = this.writeQueue.then(task, task);
        this.writeQueue = run.then(() => undefined, () => undefined);
        return run;
    }

    private async save(key: Key, data: SaverSchema): Promise<boolean> {
        if (!this.saverDB || !this.isSafeKey(String(key))) return false;

        try {
            return await this.enqueue(async () => {
                if (!this.saverDB) return false;
                this.saverDB.data.users ??= {};
                this.saverDB.data.users[String(key)] = data;
                await this.saverDB.write();
                return true;
            });
        } catch (err) {
            console.error('Saver write failed:', err);
            return false;
        }
    }

    private async load(key: Key): Promise<SaverSchema | null> {
        if (!this.saverDB || !this.isSafeKey(String(key))) return null;

        return this.enqueue(async () => {
            if (!this.saverDB) return null;
            await this.saverDB.read();
            return this.saverDB.data.users?.[String(key)] ?? null;
        });
    }

    // Loop

    public setLoop(callback: (dt: number) => void) {
        this.loopFunc = callback;
    }

    public setMaxFPS(fps: number) {
        this.maxFPS = fps;

        if (this.interval) clearInterval(this.interval);

        this.interval = setInterval(() => {
            const now = performance.now();
            const dt = (now - this.lastTick) / 1000;
            this.lastTick = now;

            if (this.loopFunc) this.loopFunc(dt);
        }, 1000 / this.maxFPS);
    }

    // Methods

    public broadcast<T = unknown>(eventName: string, data: T, clients?: Client[]) {
        if (!clients) {
            this.io.emit(eventName, data);
            return;
        }

        clients.forEach(c => c.emit(eventName, data));
    }

    public broadcastExcept<T = unknown>(eventName: string, data: T, except: Client[]) {
        const exclude = new Set(except);
        const targets = this.clients.difference(exclude);

        for (const client of targets)
            client.emit(eventName, data);
    }

    private bindDynamicListeners() {
        if (this.listenersBound) return;
        this.listenersBound = true;

        this.io.on('connection', (client: Client) => {
            for (const cb of this.joinHandlers) cb(client);

            client.on('disconnect', () => {
                for (const cb of this.leaveHandlers) cb(client);
            });

            for (const [eventName, handlers] of this.dataHandlers) {
                for (const cb of handlers) {
                    client.on(eventName, (data: unknown) => cb(data, client));
                }
            }
        });
    }

    public on<T = unknown>(eventName: string, callback: DataEventHandler<T>) {
        this.bindDynamicListeners();

        let handlers = this.dataHandlers.get(eventName);
        if (!handlers) {
            handlers = new Set();
            this.dataHandlers.set(eventName, handlers);
        }
        handlers.add(callback as DataEventHandler<any>);

        this.clients.forEach(client => client.on(eventName, (data: T) => callback(data, client)));
    }

    public onJoin(callback: ClientEventHandler) {
        this.bindDynamicListeners();
        this.joinHandlers.add(callback);
        this.clients.forEach(callback);
    }

    public onLeave(callback: ClientEventHandler) {
        this.bindDynamicListeners();
        this.leaveHandlers.add(callback);

        this.clients.forEach(client => {
            client.on('disconnect', () => callback(client));
        });
    }
}