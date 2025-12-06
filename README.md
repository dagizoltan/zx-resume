# Resumable Web Framework

A truly resumable, fine-grained reactive web framework for Deno. Designed for enterprise applications requiring zero-hydration and instant interactivity.

## Key Features

- **Zero Hydration**: Components are rendered on the server. The client boots by resuming state, not re-executing component logic.
- **Fine-Grained Reactivity**: Signal-based state management with O(1) DOM updates.
- **No Build Step**: Runs directly in Deno. Client runtime is bundled on-the-fly.
- **Server-Driven Routing**: Soft navigation preserves state while fetching new HTML.
- **Server Actions**: RPC-style server functions callable from the client.
- **Real-Time**: Built-in WebSocket support for server-pushed updates.

## Getting Started

### Prerequisites
- [Deno](https://deno.land/) (v1.30+)

### Running the Example
```bash
deno task start
```
Visit `http://localhost:8000` to see the Todo List, Routing, and Settings examples.

## Core Concepts

### Components
Components are functions that return HTML templates using `htm`.
```javascript
const Counter = component("Counter", () => {
  const count = state("count", 0);
  const inc = handler((e, ctx) => ctx.state.count.set(c => c + 1));

  return html`
    <button onClick=${inc}>Count: ${count}</button>
  `;
});
```

### Signals
Signals are the reactive primitives.
- `state(name, value)`: Creates a scoped signal.
- `globalState(name, value)`: Creates a global signal (targetable via WS).
- `computed(name, fn)`: Derived state.

### Handlers
Event handlers are serialized as strings and resumed on the client.
They receive `(event, ctx)` where `ctx` provides access to:
- `ctx.state`: Read/Write signals.
- `ctx.refs`: Access DOM elements marked with `ref`.
- `ctx.actions`: Call server actions.
- `ctx.context`: Read context values.

**Constraint**: Handlers cannot close over local variables. Use signals or `data-` attributes.

### Server Actions
Define backend logic that can be called directly from the frontend.
```javascript
registerAction("save", async (data) => {
  await db.save(data);
  return { success: true };
});

const saveHandler = handler(async (e, ctx) => {
  await ctx.actions.save({ id: 1 });
});
```

### Routing
The framework uses Server-Driven Soft Navigation.
Use the `<Link to="/path">` component. The client intercepts the click, fetches the new page HTML, replaces the body, and merges the new state, preserving existing global state (like Themes).

## Project Structure
- `src/core`: Framework runtime (Signals, Component, Router, Server).
- `src/render`: SSR engine.
- `src/client`: Client-side resumption logic.
- `examples`: Demo application.

## Testing
Run the test suite:
```bash
deno task test
```
