export type Key = string;

export default abstract class Saver<State extends object = {}> {
    public abstract save(state: State, key: Key): void | Promise<void>;
    public abstract load(key: Key): State | null | Promise<State | null>;
}