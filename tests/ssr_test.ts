
import { component, handler, state } from "../src/core/component.ts"; // Changed to named imports including state
import { html, renderToString } from "../src/render/ssr.ts";
import { assertEquals } from "https://deno.land/std@0.210.0/assert/mod.ts";
import { resetRegistry } from "../src/core/signals.ts";
import { resetComponentSystem } from "../src/core/component.ts";

Deno.test("SSR: Simple Component", () => {
    resetRegistry();
    resetComponentSystem();

    const Hello = component("Hello", () => {
        return html`<div>Hello World</div>`;
    });

    const output = renderToString(Hello);
    console.log(output);

    if (!output.includes('data-cid="c1"')) throw new Error("Missing cid");
    if (!output.includes("Hello World</div>")) throw new Error("Missing html content");
    if (!output.includes('id="__STATE__"')) throw new Error("Missing state script");
});

Deno.test("SSR: Component with State and Handler", () => {
    resetRegistry();
    resetComponentSystem();

    const Counter = component("Counter", () => {
        // Updated to use named state
        const count = state("count", 0);
        const inc = handler(function(e: any, ctx: any) { ctx.state.count.set((c: number) => c + 1) });

        return html`
            <button onClick=${inc}>
                Count: ${count}
            </button>
        `;
    });

    const output = renderToString(Counter);
    console.log(output);

    if (!output.includes('data-handler="h1:click"')) throw new Error("Missing handler attr");
    // ID should now be c1.count (or similar, assuming Counter is root c1)
    // Actually renderToString -> rootId is c1.
    // So signal ID should be "c1.count".
    if (!output.includes('<!--state:c1.count-->0')) throw new Error("Missing state marker");
    if (!output.includes('"c1.count":{"value":0')) throw new Error("Missing serialized state");
    if (!output.includes('ctx.state.count.set')) throw new Error("Missing serialized handler code");
});

import { ErrorBoundary } from "../src/core/structure.ts";

Deno.test("SSR: Error Boundary", () => {
    resetRegistry();
    resetComponentSystem();

    const BadComponent = component("Bad", () => {
        throw new Error("Oops");
    });

    const App = component("App", () => {
        return html`
            <div>
                <${ErrorBoundary} fallback=${html`<span>Error handled</span>`}>
                    <${BadComponent} />
                <//>
            </div>
        `;
    });

    const output = renderToString(App);
    console.log(output);

    if (!output.includes("Error handled")) throw new Error("Fallback not rendered");
});
