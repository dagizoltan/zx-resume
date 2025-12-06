
// src/core/server.ts

const ServerActionRegistry = new Map<string, Function>();

export type ServerAction<T = any, R = any> = (payload: T) => Promise<R>;

// In a real no-build scenario, we need a way to distinguish server vs client execution.
// This function runs on both.
// On Server: registers the function and returns the function itself (so it can be called directly or passed).
// On Client: returns a proxy that calls fetch.

// BUT, how do we know if we are on server or client?
// We can check for Deno/Node global? Or `window`.
// Or we rely on the fact that `app.ts` runs on server to define components.
// When `app.ts` runs, it registers actions.
// When `resume.ts` (client) runs, it needs to stub these actions.
// But `resume.ts` doesn't execute `app.ts`.
// The client handler just receives `ctx`.
// If the handler calls `myAction()`, `myAction` must be defined in the handler's scope.
// "Handlers CANNOT close over variables".
// So `myAction` must be passed via `ctx`?
// OR `myAction` is global?
// OR `myAction` is imported?
// If imported, the client needs `server.ts` which exports the proxy.

// If `app.ts` has:
// `const save = serverAction('save', ...)`
// `handler((e, ctx) => save(data))`
// The `save` variable is closed over.
// This violates "No closures".
// UNLESS `save` is a pure function or globally available.
// `serverAction` returns a function. `function save(data) { ... }`.
// `Function.toString()` of the handler will include `save(data)`.
// On client, `save` is not defined!

// Solution:
// 1. Pass actions via `ctx.actions`.
// 2. Register actions similarly to handlers.
// `const save = registerAction('save', ...)`
// Handler: `ctx.actions.save(data)`.

// Let's go with `ctx.actions`.

export function registerAction<T, R>(name: string, fn: (data: T) => Promise<R>) {
    // Server-side registration
    ServerActionRegistry.set(name, fn);
    return name; // Return ID? Or return a phantom function?
}

export function getServerAction(name: string) {
    return ServerActionRegistry.get(name);
}

export function getAllActionNames() {
    return Array.from(ServerActionRegistry.keys());
}

// Helper to handle requests
export async function handleActionRequest(name: string, body: any) {
    const fn = ServerActionRegistry.get(name);
    if (!fn) throw new Error(`Action ${name} not found`);
    return await fn(body);
}
