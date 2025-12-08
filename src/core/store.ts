
import { getRenderContext } from "./component.ts";
import { signal, Signal } from "./signals.ts";

export function createStore<T extends object>(name: string, initialValue: T): T {
    const ctx = getRenderContext();
    const baseId = (ctx && ctx.activeComponentId) ? `${ctx.activeComponentId}.${name}` : name;

    const signals = new Map<string | symbol, Signal<any>>();

    const getSig = (prop: string | symbol, val: any) => {
        if (!signals.has(prop)) {
            const propId = `${baseId}.${String(prop)}`;
            signals.set(prop, signal(propId, val));
        }
        return signals.get(prop)!;
    };

    // Initialize signals for existing keys
    for (const [key, val] of Object.entries(initialValue)) {
        getSig(key, val);
    }

    return new Proxy(initialValue, {
        get(t, p, r) {
            const val = Reflect.get(t, p, r);
            const s = getSig(p, val);
            s.get(); // Track
            return val;
        },
        set(t, p, v, r) {
            const success = Reflect.set(t, p, v, r);
            const s = getSig(p, v);
            s.set(v);
            return success;
        }
    });
}
