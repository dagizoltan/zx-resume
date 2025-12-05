
import { Hono } from "https://deno.land/x/hono@v3.12.0/mod.ts";
import * as esbuild from "https://deno.land/x/esbuild@v0.20.0/mod.js";
import { denoPlugins } from "https://deno.land/x/esbuild_deno_loader@0.8.5/mod.ts";

import { component, handler, state, globalState, createContext, useContext, useRef } from "../src/core/component.ts";
import { html, renderToString } from "../src/render/ssr.ts";
import { resetRegistry, computed, batch, createResource } from "../src/core/signals.ts";
import { resetComponentSystem } from "../src/core/component.ts";
import { For, Show } from "../src/core/structure.ts";
import { Link } from "../src/core/router.ts";
import { registerAction, handleActionRequest } from "../src/core/server.ts";
import { createForm } from "../src/core/form.ts";

const app = new Hono();

// --- Realtime ---
// We need to upgrade connections.
// Store sockets
const sockets = new Set<WebSocket>();

// --- Context ---
const ThemeContext = createContext("Theme", { dark: false, name: "Default" });

// --- Server Actions ---
registerAction("saveSettings", async (data: any) => {
    console.log("Server Action: Saving settings", data);
    await new Promise(resolve => setTimeout(resolve, 500));
    return { success: true, timestamp: Date.now() };
});

// --- Components ---

const TodoList = component("TodoList", () => {
  const todos = state("todos", [
    { id: 1, text: "Learn Resumability", done: false },
    { id: 2, text: "Build Framework", done: false }
  ]);

  const inputRef = useRef("todoInput");

  const addTodo = handler((e: any, ctx: any) => {
    const input = ctx.refs.todoInput;
    const text = input.value;
    if (!text) return;

    ctx.state.todos.set((list: any[]) => [
      ...list,
      { id: Date.now(), text, done: false }
    ]);
    input.value = "";
    input.focus();
  });

  const toggleTodo = handler((e: any, ctx: any) => {
    const id = parseInt(e.target.closest('li').getAttribute('data-id'));
    ctx.state.todos.set((list: any[]) => list.map((t: any) =>
        t.id === id ? { ...t, done: !t.done } : t
    ));
  });

  const removeTodo = handler((e: any, ctx: any) => {
      const id = parseInt(e.target.closest('li').getAttribute('data-id'));
      ctx.state.todos.set((list: any[]) => list.filter((t: any) => t.id !== id));
  });

  const clearAll = handler((e: any, ctx: any) => {
      const theme = ctx.context.Theme;
      console.log("Clearing all todos with theme:", theme);
      ctx.state.todos.set([]);
  });

  return html`
    <div style="border: 1px solid #ccc; padding: 20px; border-radius: 8px; max-width: 400px;">
      <h3>Todo List</h3>
      <div style="display: flex; gap: 10px; margin-bottom: 10px;">
        <input ref=${inputRef} placeholder="New Item" />
        <button onClick=${addTodo}>Add</button>
        <button onClick=${clearAll}>Clear All</button>
      </div>

      <ul>
        <${For} each=${todos}>
          ${(item: any) => html`
            <li style="display: flex; justify-content: space-between; padding: 5px; background: #f9f9f9; margin-bottom: 5px;"
                data-id="${item.id}">
              <span style="text-decoration: ${item.done ? 'line-through' : 'none'}"
                    onClick=${toggleTodo}>
                ${item.text}
              </span>
              <button onClick=${removeTodo} style="color: red;">X</button>
            </li>
          `}
        <//>
      </ul>

      <${Show} when=${computed("isEmpty", () => todos.get().length === 0)}>
         ${() => html`<p style="color: #999; text-align: center;">No items yet.</p>`}
      <//>
    </div>
  `;
});

const Settings = component("Settings", () => {
    const profile = createResource("profile", async () => {
        await new Promise(r => setTimeout(r, 100));
        return { username: "jules", email: "jules@example.com" };
    });

    const saveStatus = state("saveStatus", "");

    // We can't init form with async data easily in one pass without Suspense.
    // But we can update form fields when data loads.
    // Or we can just use defaults and bind.

    // For simplicity, let's assume we want to validate email.
    const form = createForm({
        initialValues: { email: "" },
        validate: (vals) => ({
            email: vals.email.includes("@") ? null : "Invalid email"
        })
    });

    // Effect to update form when profile loads
    const data = profile.data.get();
    if (data && form.fields.email.get() === "") {
        form.fields.email.set(data.email);
    }

    const save = handler(async (e: any, ctx: any) => {
        // We need to trigger validation?
        // form logic is inside component closure.
        // Handler runs on client.
        // `form` variable is NOT available in handler unless we put it in `ctx.state`?
        // `createForm` returns signals. We should expose these signals to `state`.
        // `form.fields.email` IS a signal.
        // So `ctx.state['form.email']` accesses it.

        // Validation logic (`validate` fn) is NOT serialized.
        // So client-side validation requires recreating the form logic on client?
        // Or serializing the validator?
        // For Phase 5 "No Build Step", serializing functions is our way.
        // But `createForm` logic is complex to serialize.

        // Workaround: Simple manual validation in handler for now,
        // OR we accept that `createForm` is server-side only for initial render
        // and we need to duplicate logic or use shared logic?

        // If we want client-side validation, we need the validator function on client.
        // Let's implement manual validation in handler for this demo to save complexity.

        const email = ctx.state['form.email'].get();
        if (!email.includes("@")) {
            ctx.state['form.error.email'].set("Invalid email (Client)");
            return;
        }
        ctx.state['form.error.email'].set(null);

        ctx.state.saveStatus.set("Saving...");
        try {
            const result = await ctx.actions.saveSettings({ email });
            ctx.state.saveStatus.set("Saved at " + new Date(result.timestamp).toLocaleTimeString());
        } catch (err) {
            ctx.state.saveStatus.set("Error saving");
        }
    });

    const onInput = handler((e: any, ctx: any) => {
        ctx.state['form.email'].set(e.target.value);
        // We could clear error
        ctx.state['form.error.email'].set(null);
    });

    return html`
        <div>
            <h2>Settings</h2>
            <${Show} when=${profile.loading}>
                ${() => html`<p>Loading profile...</p>`}
            <//>

            <${Show} when=${computed("hasData", () => !!profile.data.get())}>
                ${() => html`
                    <div>
                        <p>Username: ${profile.data.get()?.username}</p>
                        <p>
                            Email:
                            <input value="${form.fields.email}" onInput=${onInput} />
                            <span style="color: red; margin-left: 10px;">${form.errors.email}</span>
                        </p>
                        <button onClick=${save}>Save Changes</button>
                        <p>${saveStatus}</p>
                    </div>
                `}
            <//>
        </div>
    `;
});

const Live = component("Live", () => {
    // Global signal for websocket targeting
    const ticker = globalState("ticker", 0);

    return html`
        <div style="border: 1px solid #007bff; padding: 20px; border-radius: 8px;">
            <h2>Live Data</h2>
            <p>Server Ticker: <strong style="font-size: 2em">${ticker}</strong></p>
            <p><small>(Updated via WebSocket)</small></p>
        </div>
    `;
});

const Layout = component("Layout", (props: { children: any }) => {
    return html`
        <html>
            <head>
                <title>Resumable App</title>
                <meta name="ws-endpoint" content="/ws" />
                <style>body { font-family: sans-serif; padding: 2em; } a { margin-right: 10px; }</style>
            </head>
            <body>
                <nav style="margin-bottom: 20px; border-bottom: 1px solid #eee; padding-bottom: 10px;">
                    <${Link} to="/">Home<//>
                    <${Link} to="/about">About<//>
                    <${Link} to="/settings">Settings<//>
                    <${Link} to="/live">Live<//>
                </nav>

                <main>
                    ${props.children}
                </main>

                <script type="module" src="/client.js"></script>
                <script type="module">
                    import { resume } from "/client.js";
                    resume();
                </script>
            </body>
        </html>
    `;
});

const Home = component("Home", () => {
    return html`
        <${ThemeContext.Provider} value=${{ dark: false, name: "Light" }}>
            <h2>Home</h2>
            <p>Welcome to the resumable todo list.</p>
            <${TodoList} />
        <//>
    `;
});

const About = component("About", () => {
    return html`
        <h2>About</h2>
        <p>This is a demo of a resumable web framework built from scratch.</p>
        <${Link} to="/">Go Back Home<//>
    `;
});

// --- Bundler ---

let clientBundle = "";

async function bundleClient() {
    console.log("Bundling client...");
    try {
        const result = await esbuild.build({
            plugins: [...denoPlugins()],
            entryPoints: ["./src/client/resume.ts"],
            write: false,
            bundle: true,
            format: "esm",
            target: "es2020",
        });

        if (result.errors.length > 0) {
            console.error("Build failed:", result.errors);
            clientBundle = `console.error("Bundle failed: ${JSON.stringify(result.errors)}")`;
        } else {
            clientBundle = result.outputFiles[0].text;
            console.log("Client bundled successfully.");
        }
    } catch (e) {
        console.error("Bundling error:", e);
        clientBundle = `console.error("Bundling error: ${e}")`;
    }
    esbuild.stop();
}

await bundleClient();

// --- Routes ---

app.get("/client.js", (c) => {
    return c.body(clientBundle, 200, {
        "Content-Type": "application/javascript"
    });
});

app.get("/", (c) => {
    try {
        resetRegistry();
        resetComponentSystem();
        const htmlOutput = renderToString(component("Root", () => html`<${Layout}><${Home} /><//>`));
        return c.html(htmlOutput);
    } catch (e) {
        return c.text(String(e), 500);
    }
});

app.get("/about", (c) => {
    resetRegistry();
    resetComponentSystem();
    const htmlOutput = renderToString(component("Root", () => html`<${Layout}><${About} /><//>`));
    return c.html(htmlOutput);
});

app.get("/settings", (c) => {
    resetRegistry();
    resetComponentSystem();
    const htmlOutput = renderToString(component("Root", () => html`<${Layout}><${Settings} /><//>`));
    return c.html(htmlOutput);
});

app.get("/live", (c) => {
    resetRegistry();
    resetComponentSystem();
    const htmlOutput = renderToString(component("Root", () => html`<${Layout}><${Live} /><//>`));
    return c.html(htmlOutput);
});

app.post("/_action/:name", async (c) => {
    const name = c.req.param("name");
    const body = await c.req.json();
    try {
        const result = await handleActionRequest(name, body);
        return c.json(result);
    } catch (e) {
        return c.json({ error: String(e) }, 500);
    }
});

// WebSocket Handler (Deno specific)
app.get("/ws", (c) => {
    if (c.req.raw.headers.get("upgrade") !== "websocket") {
        return c.text("Not a websocket request", 400);
    }
    const { socket, response } = Deno.upgradeWebSocket(c.req.raw);

    socket.onopen = () => {
        sockets.add(socket);
        console.log("WS connected");
    };
    socket.onclose = () => {
        sockets.delete(socket);
    };
    return response;
});

// Ticker Loop
setInterval(() => {
    const msg = JSON.stringify({
        id: "ticker",
        value: Math.floor(Math.random() * 100)
    });

    // Broadcast to all
    for (const s of sockets) {
        try { s.send(msg); } catch(e) {}
    }
}, 1000);

console.log("Server running on http://localhost:8000");
Deno.serve({ port: 8000, hostname: "0.0.0.0" }, app.fetch);
