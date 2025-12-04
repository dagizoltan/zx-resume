
import { StateRegistry } from "./signals.ts";

export function initWebSocket(url: string) {
    if (typeof WebSocket === "undefined") return; // SSR check (though this runs on client)

    const ws = new WebSocket(url);
    ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            if (data.id && "value" in data) {
                const s = StateRegistry.get(data.id);
                if (s && 'set' in s) {
                    (s as any).set(data.value);
                }
            }
        } catch (e) {
            console.error("WS error", e);
        }
    };
    return ws;
}
