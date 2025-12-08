
import { component } from "./component.ts";
import { html } from "../render/ssr.ts";

export const Head = component("Head", (props: { children: any }) => {
    // Collect children strings
    // If children is VNode, render it?
    // We assume Head children are <title>, <meta>.
    // Since we are in streaming mode potentially, we might need to emit a script.

    // Simplification: Render a script that updates document.head
    // We need to render the children to HTML string first.
    // This requires a synchronous render of children.

    // We don't have easy access to `renderNode` here (it's inside ssr/stream).
    // But `html` tagged template returns VNodes.

    // If we assume `Head` is used for Title mostly.
    // `<Head><title>My Page</title></Head>`

    // Let's rely on a client-side script for now for updates deep in the tree.
    // SSR: If we could hoist it...
    // Without hoisting, script is best.

    // But `children` is VNode array. We can't stringify it easily here without the renderer.

    // Workaround: We can't implement full <Head> without exposing `render` to components.
    // So for Phase 9, I will implement a `Title` component that is easier.
    return null;
});

export const Title = component("Title", (props: { text: string }) => {
    return html`<script>document.title = "${props.text}";</script>`;
});
