
import { component } from "../src/core/component.ts";
import { html, renderToString } from "../src/render/ssr.ts";
import { resetRegistry } from "../src/core/signals.ts";
import { resetComponentSystem } from "../src/core/component.ts";
import { For } from "../src/core/structure.ts";

const items = Array.from({ length: 10000 }, (_, i) => ({ id: i, text: `Item ${i}` }));

const List = component("List", () => {
    return html`
        <ul>
            <${For} each=${items}>
                ${(item: any) => html`<li>${item.text}</li>`}
            <//>
        </ul>
    `;
});

const start = performance.now();
resetRegistry();
resetComponentSystem();
const output = renderToString(List);
const end = performance.now();

console.log(`Rendered 10,000 items in ${(end - start).toFixed(2)}ms`);
console.log(`Output length: ${output.length} chars`);
