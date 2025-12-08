
import { renderToString } from "../render/ssr.ts";
import { component } from "../core/component.ts";
import { html } from "../render/ssr.ts";
import { resetRegistry } from "../core/signals.ts";
import { resetComponentSystem } from "../core/component.ts";
import { Layout, Home, About, Settings, ComponentsDemo, Live } from "../../examples/app.ts";

const routes = [
    { path: "/", component: Home, filename: "index.html" },
    { path: "/about", component: About, filename: "about.html" },
    // Settings, Components, Live might need context/server actions setup which SSG might not handle perfectly without mocking.
    // But we can try rendering them.
    { path: "/components", component: ComponentsDemo, filename: "components.html" },
];

async function prerender() {
    console.log("Starting SSG...");
    try {
        await Deno.mkdir("dist", { recursive: true });
    } catch { }

    for (const route of routes) {
        console.log(`Rendering ${route.path}...`);
        resetRegistry();
        resetComponentSystem();

        // We need to wrap in Layout like app.ts does
        const Page = component("Root", () => html`<${Layout}><${route.component} /><//>`);

        const htmlOutput = renderToString(Page);
        await Deno.writeTextFile(`dist/${route.filename}`, htmlOutput);
    }

    // Also copy client bundle?
    // We need to generate client.js.
    // We can use the same esbuild logic or just fetch it from the running server?
    // Better: reuse build logic. But build logic is inside `app.ts` as top-level await.
    // It runs when we import `app.ts`.
    // `clientBundle` variable in `app.ts` is not exported.
    // We should export `clientBundle` or a function to build it.

    console.log("SSG Complete.");
}

if (import.meta.main) {
    prerender();
}
