import Saver from './Saver.ts';

const localStorageKey = '@tscratch/saver_local';

export default class LocalSaver<State extends object = {}> extends Saver<State> {

    public override save(state: State): void {
        localStorage.setItem(localStorageKey, JSON.stringify(state));
    }

    public override load(): State | null {

        const saved = localStorage.getItem(localStorageKey);
        if (!saved) return null;

        try {
            return JSON.parse(saved) as State;
        }
        catch (err) {
            return null;
        }
    }
}

const saver = new LocalSaver<{
    level: number;
    health: number;
    username: string;
}>();

saver.save({
    username: 'guest',
    health: 100,
    level: 1
});

const shit = saver.load();