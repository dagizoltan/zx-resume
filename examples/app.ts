
import { Hono } from "https://deno.land/x/hono@v3.12.0/mod.ts";
import * as esbuild from "https://deno.land/x/esbuild@v0.20.0/mod.js";
import { denoPlugins } from "https://deno.land/x/esbuild_deno_loader@0.8.5/mod.ts";

import { component, handler, state, createContext, useContext, useRef } from "../src/core/component.ts";
import { html, renderToString } from "../src/render/ssr.ts";
import { resetRegistry, computed, batch } from "../src/core/signals.ts";
import { resetComponentSystem } from "../src/core/component.ts";
import { For, Show } from "../src/core/structure.ts";
import { Link } from "../src/core/router.ts";

const app = new Hono();

// --- Context ---
const ThemeContext = createContext("Theme", { dark: false, name: "Default" });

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
      // Demonstrate batching (though simple set is atomic usually, batch helps if we had derived signals)
      // Also demonstrate accessing context
      const theme = ctx.context.Theme;
      console.log("Clearing all todos with theme:", theme);

      // We can't import `batch` here because this function string is serialized to client.
      // But `batch` is not exposed on `ctx`.
      // We need to expose `batch` on `ctx` or global if we want to use it in handlers!
      // Or we just rely on the fact that handler execution is synchronous?
      // Does the framework batch handler execution?
      // Not currently.

      // For now, standard set.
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
    resetRegistry();
    resetComponentSystem();
    const htmlOutput = renderToString(component("Root", () => html`<${Layout}><${Home} /><//>`));
    return c.html(htmlOutput);
});

app.get("/about", (c) => {
    resetRegistry();
    resetComponentSystem();
    const htmlOutput = renderToString(component("Root", () => html`<${Layout}><${About} /><//>`));
    return c.html(htmlOutput);
});

console.log("Server running on http://localhost:8000");
Deno.serve({ port: 8000, hostname: "0.0.0.0" }, app.fetch);
