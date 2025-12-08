
import { Hono } from "https://deno.land/x/hono@v3.12.0/mod.ts";
import * as esbuild from "https://deno.land/x/esbuild@v0.20.0/mod.js";
import { denoPlugins } from "https://deno.land/x/esbuild_deno_loader@0.8.5/mod.ts";

import { component, handler, state, globalState, createContext, useContext, useRef } from "../src/core/component.ts";
import { html, renderToString } from "../src/render/ssr.ts";
import { renderToStream } from "../src/render/stream.ts"; // Import Streaming
import { resetRegistry, computed, batch, createResource } from "../src/core/signals.ts";
import { resetComponentSystem } from "../src/core/component.ts";
import { For, Show } from "../src/core/structure.ts";
import { Link } from "../src/core/router.ts";
import { registerAction, handleActionRequest } from "../src/core/server.ts";
import { createForm } from "../src/core/form.ts";
import { Button, Card, Input, Modal } from "../src/ui/index.ts"; // UI Kit
import { reloadScript } from "../src/core/dev.ts";
import { Title } from "../src/core/head.ts";
import { Suspense } from "../src/core/structure.ts";

const app = new Hono();

// --- Realtime ---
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
    <${Card} title="Todo List">
      <div style="display: flex; gap: 10px; margin-bottom: 10px;">
        <input ref=${inputRef} placeholder="New Item" style="padding: 8px; border: 1px solid #ccc; border-radius: 4px;" />
        <${Button} onClick=${addTodo}>Add<//>
        <${Button} variant="secondary" onClick=${clearAll}>Clear All<//>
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
              <${Button} onClick=${removeTodo} style="color: red; background: none; padding: 0;">X<//>
            </li>
          `}
        <//>
      </ul>

      <${Show} when=${computed("isEmpty", () => todos.get().length === 0)}>
         ${() => html`<p style="color: #999; text-align: center;">No items yet.</p>`}
      <//>
    <//>
  `;
});

const SettingsContent = component("SettingsContent", (props: { profile: any, form: any }) => {
    const data = props.profile.read(); // This will throw if loading

    // We can't update form signals here during render easily without effect
    // But since we have data, we can set it.
    if (props.form.fields.email.get() === "") {
        props.form.fields.email.set(data.email);
    }

    return html`
        <${Card} title="Profile">
            <p>Username: ${data.username}</p>
            <p>
                Email:
                <${Input} value="${props.form.fields.email}" onInput=${props.form.onInput} />
                <span style="color: red; margin-left: 10px;">${props.form.errors.email}</span>
            </p>
            <${Button} onClick=${props.form.save}>Save Changes<//>
            <p>${props.form.saveStatus}</p>
        <//>
    `;
});

const Settings = component("Settings", () => {
    const profile = createResource("profile", async () => {
        await new Promise(r => setTimeout(r, 2000)); // Longer delay to see Suspense
        return { username: "jules", email: "jules@example.com" };
    });

    const saveStatus = state("saveStatus", "");
    const form = createForm({
        initialValues: { email: "" },
        validate: (vals) => ({
            email: vals.email.includes("@") ? null : "Invalid email"
        })
    });

    // We extract handler logic to pass down
    const save = handler(async (e: any, ctx: any) => {
        const email = ctx.state['form.email'].get();
        if (!email.includes("@")) {
            ctx.state['form.error.email'].set("Invalid email");
            return;
        }
        ctx.state['form.error.email'].set(null);
        ctx.state.saveStatus.set("Saving...");
        try {
            await ctx.actions.saveSettings({ email });
            ctx.state.saveStatus.set("Saved!");
        } catch (err) { ctx.state.saveStatus.set("Error"); }
    });

    const onInput = handler((e: any, ctx: any) => {
        ctx.state['form.email'].set(e.target.value);
        ctx.state['form.error.email'].set(null);
    });

    const formProps = { fields: form.fields, errors: form.errors, save, onInput, saveStatus };

    return html`
        <div>
            <${Title} text="Settings" />
            <h2>Settings</h2>
            <${Suspense} fallback=${html`<p>Loading Profile (Suspense)...</p>`}>
                <${SettingsContent} profile=${profile} form=${formProps} />
            <//>
        </div>
    `;
});


const ComponentsDemo = component("ComponentsDemo", () => {
    const showModal = state("showModal", false);
    const open = handler((e: any, ctx: any) => ctx.state.showModal.set(true));
    const close = handler((e: any, ctx: any) => ctx.state.showModal.set(false));

    return html`
        <div>
            <h2>UI Components</h2>
            <${Card} title="Interactions">
                <${Button} onClick=${open}>Open Modal<//>
            <//>

            <${Modal} isOpen=${showModal} title="Demo Modal" onClose=${close}>
                <p>This is a resumable modal!</p>
                <${Button} onClick=${close}>Close<//>
            <//>
        </div>
    `;
});

const Live = component("Live", () => {
    const ticker = globalState("ticker", 0);
    return html`
        <${Card} title="Live Data" style="border-color: #007bff">
            <p>Server Ticker: <strong style="font-size: 2em">${ticker}</strong></p>
            <p><small>(Updated via WebSocket)</small></p>
        <//>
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
                    <${Link} to="/components">Components<//>
                    <${Link} to="/live">Live<//>
                    <${Link} to="/stream">Stream<//>
                </nav>

                <main>
                    ${props.children}
                </main>

                <script type="module" src="/client.js"></script>
                <script type="module">
                    import { resume } from "/client.js";
                    resume();
                </script>
                <script dangerouslySetInnerHTML={{ __html: ${JSON.stringify(reloadScript)} }}></script>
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

// Large list for streaming demo
const StreamPage = component("StreamPage", () => {
    // Generate 1000 items
    const items = Array.from({ length: 1000 }, (_, i) => ({ id: i, text: `Item ${i}` }));
    return html`
        <h2>Streaming Demo</h2>
        <p>This page is streamed from the server.</p>
        <ul>
            <${For} each=${items}>
                ${(item: any) => html`<li>${item.text}</li>`}
            <//>
        </ul>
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
    const stream = renderToStream(component("Root", () => html`<${Layout}><${Settings} /><//>`));
    return c.body(stream, 200, {
        "Content-Type": "text/html; charset=UTF-8",
        "Transfer-Encoding": "chunked"
    });
});

app.get("/components", (c) => {
    resetRegistry();
    resetComponentSystem();
    const htmlOutput = renderToString(component("Root", () => html`<${Layout}><${ComponentsDemo} /><//>`));
    return c.html(htmlOutput);
});

app.get("/live", (c) => {
    resetRegistry();
    resetComponentSystem();
    const htmlOutput = renderToString(component("Root", () => html`<${Layout}><${Live} /><//>`));
    return c.html(htmlOutput);
});

// Streaming Route
app.get("/stream", (c) => {
    resetRegistry();
    resetComponentSystem();
    const stream = renderToStream(component("Root", () => html`<${Layout}><${StreamPage} /><//>`));
    return c.body(stream, 200, {
        "Content-Type": "text/html; charset=UTF-8",
        "Transfer-Encoding": "chunked"
    });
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
    };
    socket.onclose = () => {
        sockets.delete(socket);
    };
    return response;
});

// Dev Endpoints
app.get("/_dev/reload", (c) => {
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    // Keep connection open
    return c.body(readable, 200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive"
    });
});

app.get("/_dev/ping", (c) => c.text("pong"));

if (import.meta.main) {
    setInterval(() => {
        const msg = JSON.stringify({
            id: "ticker",
            value: Math.floor(Math.random() * 100)
        });
        for (const s of sockets) {
            try { s.send(msg); } catch(e) {}
        }
    }, 1000);

    console.log("Server running on http://localhost:8000");
    Deno.serve({ port: 8000, hostname: "0.0.0.0" }, app.fetch);
}

export { app, Layout, Home, About, Settings, ComponentsDemo, Live };
