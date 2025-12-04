
import { Hono } from "https://deno.land/x/hono@v3.12.0/mod.ts";
import * as esbuild from "https://deno.land/x/esbuild@v0.20.0/mod.js";
import { denoPlugins } from "https://deno.land/x/esbuild_deno_loader@0.8.5/mod.ts";

import { component, handler, state, createContext, useContext, useRef } from "../src/core/component.ts";
import { html, renderToString } from "../src/render/ssr.ts";
import { resetRegistry, computed } from "../src/core/signals.ts";
import { resetComponentSystem } from "../src/core/component.ts";
import { For, Show } from "../src/core/structure.ts";

const app = new Hono();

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

  return html`
    <div style="border: 1px solid #ccc; padding: 20px; border-radius: 8px; max-width: 400px;">
      <h3>Todo List</h3>
      <div style="display: flex; gap: 10px; margin-bottom: 10px;">
        <input ref=${inputRef} placeholder="New Item" />
        <button onClick=${addTodo}>Add</button>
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

const App = component("App", () => {
    return html`
        <html>
            <head>
                <title>Resumable Todo</title>
                <style>body { font-family: sans-serif; padding: 2em; }</style>
            </head>
            <body>
                <h1>Resumable Framework Phase 2</h1>
                <${TodoList} />

                <script type="module" src="/client.js"></script>
                <script type="module">
                    import { resume } from "/client.js";
                    resume();
                </script>
            </body>
        </html>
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
        const htmlOutput = renderToString(App);
        return c.html(htmlOutput);
    } catch (e) {
        console.error("Render Error:", e);
        return c.text(String(e), 500);
    }
});

console.log("Server running on http://localhost:8000");
Deno.serve({ port: 8000, hostname: "0.0.0.0" }, app.fetch);
