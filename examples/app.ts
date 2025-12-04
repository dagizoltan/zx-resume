
import { Hono } from "https://deno.land/x/hono@v3.12.0/mod.ts";
import * as esbuild from "https://deno.land/x/esbuild@v0.20.0/mod.js";
import { denoPlugins } from "https://deno.land/x/esbuild_deno_loader@0.8.5/mod.ts";

import { component, handler, state, createContext, useContext, useRef } from "../src/core/component.ts";
import { html, renderToString } from "../src/render/ssr.ts";
import { resetRegistry, computed, batch, createResource } from "../src/core/signals.ts";
import { resetComponentSystem } from "../src/core/component.ts";
import { For, Show } from "../src/core/structure.ts";
import { Link } from "../src/core/router.ts";
import { registerAction, handleActionRequest } from "../src/core/server.ts";

const app = new Hono();

// --- Context ---
const ThemeContext = createContext("Theme", { dark: false, name: "Default" });

// --- Server Actions ---
registerAction("saveSettings", async (data: any) => {
    console.log("Server Action: Saving settings", data);
    // Simulate DB delay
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
    // Resource to fetch profile (simulated)
    // createResource expects a promise.
    // In SSR, we execute this. If it's async, the Signals are created with undefined/loading=true.
    // We don't have SSR Suspense yet, so HTML will have "Loading..." or empty.
    // Client will re-fetch?
    // createResource runs on both.

    const profile = createResource("profile", async () => {
        await new Promise(r => setTimeout(r, 100)); // Simulate delay
        return { username: "jules", email: "jules@example.com" };
    });

    const saveStatus = state("saveStatus", "");
    const emailRef = useRef("emailInput");

    const save = handler(async (e: any, ctx: any) => {
        const email = ctx.refs.emailInput.value;
        ctx.state.saveStatus.set("Saving...");

        try {
            const result = await ctx.actions.saveSettings({ email });
            ctx.state.saveStatus.set("Saved at " + new Date(result.timestamp).toLocaleTimeString());
        } catch (err) {
            ctx.state.saveStatus.set("Error saving");
        }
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
                        <p>Email: <input ref=${emailRef} value="${profile.data.get()?.email}" /></p>
                        <button onClick=${save}>Save Changes</button>
                        <p>${saveStatus}</p>
                    </div>
                `}
            <//>
        </div>
    `;
});

const Layout = component("Layout", (props: { children: any }) => {
    return html`
        <html>
            <head>
                <title>Resumable App</title>
                <style>body { font-family: sans-serif; padding: 2em; } a { margin-right: 10px; }</style>
            </head>
            <body>
                <nav style="margin-bottom: 20px; border-bottom: 1px solid #eee; padding-bottom: 10px;">
                    <${Link} to="/">Home<//>
                    <${Link} to="/about">About<//>
                    <${Link} to="/settings">Settings<//>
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
        <p>It features:</p>
        <ul>
            <li>Zero Hydration</li>
            <li>Signal Reactivity</li>
            <li>Server-Driven Routing (Soft Navigation)</li>
            <li>Server Actions (RPC)</li>
        </ul>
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
        console.error("Render Error:", e);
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

// Server Action Handler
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

console.log("Server running on http://localhost:8000");
Deno.serve({ port: 8000, hostname: "0.0.0.0" }, app.fetch);
