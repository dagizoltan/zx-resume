
import { Hono } from "https://deno.land/x/hono@v3.12.0/mod.ts";
import * as esbuild from "https://deno.land/x/esbuild@v0.20.0/mod.js";
import { denoPlugins } from "https://deno.land/x/esbuild_deno_loader@0.8.5/mod.ts";

import { component, handler, state, createContext, useContext } from "../src/core/component.ts";
import { html, renderToString } from "../src/render/ssr.ts";
import { resetRegistry, computed } from "../src/core/signals.ts";
import { resetComponentSystem } from "../src/core/component.ts";

const app = new Hono();

// --- Theme Context ---
const ThemeContext = createContext('theme', { dark: false });

const Toolbar = component('Toolbar', () => {
  const theme = useContext(ThemeContext);
  // Derived signal for class name
  // Note: computed needs name scope, but useContext returns a derived signal already.
  // We can just use the signal value.
  // But wait, `theme` is a Signal<{dark: boolean}>.
  // We need to derive 'dark' or 'light' string from it.

  // Let's create a computed signal inside this component
  // `useContext` returns a signal.
  const themeClass = computed("themeClass", () => theme.get().dark ? 'dark' : 'light');

  return html`
    <div class=${themeClass} style="padding: 10px; border: 1px solid #999; margin-bottom: 10px;">
      Toolbar (Theme: ${themeClass})
    </div>
  `;
});

const Counter = component("Counter", (props: any) => {
  const count = state("count", props.initial || 0);
  const increment = handler((e: any, ctx: any) => ctx.state.count.set((c: number) => c + 1));

  return html`
    <div style="border: 1px solid #ccc; padding: 20px; border-radius: 8px;">
      <h3>Counter</h3>
      <p>Count: ${count}</p>
      <button onClick=${increment}>Increment</button>
    </div>
  `;
});

const App = component("App", () => {
    const theme = state("theme", { dark: true });

    const toggleTheme = handler((e: any, ctx: any) => {
        ctx.state.theme.set((t: any) => ({ dark: !t.dark }));
    });

    return html`
        <html>
            <head>
                <title>Resumable Framework</title>
                <style>
                    body { font-family: sans-serif; padding: 2em; }
                    .dark { background: #333; color: white; }
                    .light { background: #eee; color: black; }
                </style>
            </head>
            <body>
                <h1>Resumable App</h1>

                <${ThemeContext.Provider} value=${theme}>
                    <${Toolbar} />
                    <button onClick=${toggleTheme}>Toggle Theme</button>

                    <hr/>

                    <!-- New Syntax Test -->
                    <${Counter} initial=${10} />

                <//>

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
    resetRegistry();
    resetComponentSystem();
    const htmlOutput = renderToString(App);
    return c.html(htmlOutput);
});

console.log("Server running on http://localhost:8000");
Deno.serve({ port: 8000, hostname: "0.0.0.0" }, app.fetch);
