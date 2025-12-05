
import { ComponentDef, RenderContext, setRenderContext, getComponent } from "../core/component.ts";
import { Signal, StateRegistry } from "../core/signals.ts";
import { getAllActionNames } from "../core/server.ts";

// Helper to encode string to Uint8Array
const encoder = new TextEncoder();
function encode(str: string) {
    return encoder.encode(str);
}

export function renderToStream(RootComponent: ComponentDef, props: any = {}): ReadableStream {
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();

    // 1. Initialize Context
    const ctx: RenderContext = {
        activeComponentId: null,
        componentStack: [],
        handlers: new Map(),
        contexts: new Map(),
        actions: new Set(),
        tree: new Map(),
        counters: {
            component: 0,
            handler: 0,
            context: 0
        },
        templates: new Map()
    };

    // We need to run the render process.
    // Since our `renderNode` is recursive and synchronous, we can't easily yield unless we refactor it to be a generator.
    // Refactoring the entire render engine to generators is a big change.

    // ALTERNATIVE:
    // We can run the render synchronously to get the HTML string (buffered),
    // BUT we stream it as:
    // 1. Head (buffered)
    // 2. Body content (buffered)
    // 3. Scripts (buffered)

    // Wait, true streaming means sending chunks *while* rendering.
    // If `renderNode` takes 100ms, we want to send the first part immediately.
    // To do this, `renderNode` must be async or generator.
    // My current `renderNode` relies on `renderToString` which returns a string.

    // Given the constraints and the existing synchronous architecture, "Streaming" in Node/Deno usually means pushing the body, then the scripts.
    // Even if we buffer the HTML body generation, sending it *before* the scripts is "streaming" the response (TTFB improvement if we flush early, though buffering the whole body negates some benefits).

    // To get TRUE streaming (rendering chunks), I would need `renderNode` to be a generator `*renderNode`.
    // Let's implement a `*renderNodeGenerator` in this file, mirroring `ssr.ts`.
    // This duplicates logic but separates concerns.

    // NOTE: `htm` templates return VNodes.
    // We walk the VNodes.

    (async () => {
        try {
            setRenderContext(ctx);
            const rootId = `c${++ctx.counters.component}`;

            // Generator function
            function* renderNodeGen(node: any, parentId: string | null): Generator<string> {
                if (node === null || node === undefined) return;
                if (typeof node === 'string' || typeof node === 'number') {
                    yield String(node);
                    return;
                }
                if (typeof node === 'boolean') return;

                if (node && typeof (node as any).get === 'function' && typeof (node as any).subscribe === 'function') {
                    const s = node as Signal<any>;
                    yield `<!--state:${s.id}-->${s.get()}`;
                    return;
                }

                // VNode
                let tag = node.tag;
                if (typeof tag === 'string') {
                    const comp = getComponent(tag);
                    if (comp) tag = comp;
                }

                if (typeof tag === 'object' && 'fn' in tag) {
                    const compDef = tag as ComponentDef;
                    const cid = parentId === null ? rootId : `c${++ctx.counters.component}`;

                    ctx.tree.set(cid, { parent: parentId, children: [] });
                    if (parentId) ctx.tree.get(parentId)!.children.push(cid);

                    const prevActive = ctx.activeComponentId;
                    ctx.activeComponentId = cid;
                    ctx.componentStack.push(cid);

                    const componentProps = node.props || {};
                    componentProps.children = node.children;

                    const result = compDef.fn(componentProps);

                    // Logic from ssr.ts for prop injection
                    const isElement = result && typeof result === 'object' && 'tag' in result && typeof result.tag === 'string';
                    const isSpecial = compDef.name === 'For' || compDef.name === 'Show';

                    if (isElement && !isSpecial) {
                        result.props = { ...(result.props || {}), 'data-cid': cid };
                        // Recurse
                        yield* renderNodeGen(result, cid);
                    } else {
                        // Wrapper
                        let structAttr = '';
                        if (compDef.name === 'For') {
                            const signal = (componentProps.each && typeof componentProps.each.get === 'function') ? componentProps.each : null;
                            if (signal) structAttr = ` data-struct="for:${signal.id}"`;
                        } else if (compDef.name === 'Show') {
                            const signal = (componentProps.when && typeof componentProps.when.get === 'function') ? componentProps.when : null;
                            if (signal) structAttr = ` data-struct="show:${signal.id}"`;
                        }

                        yield `<div style="display:contents" data-cid="${cid}"${structAttr}>`;
                        yield* renderNodeGen(result, cid);
                        yield `</div>`;
                    }

                    ctx.componentStack.pop();
                    ctx.activeComponentId = prevActive;
                    return;
                }

                // HTML Element
                if (typeof tag === 'string') {
                    // Render Element Start
                    let propsString = '';
                    let handlerIds: string[] = [];
                    let stateDeps: string[] = [];
                    let bindAttrs: string[] = [];

                    const props = node.props;
                    if (props) {
                        for (const [key, val] of Object.entries(props)) {
                            if (key.startsWith('on') && typeof val === 'string') {
                                const eventName = key.slice(2).toLowerCase();
                                handlerIds.push(`${val}:${eventName}`);
                                continue;
                            }
                            if (key === 'children') continue;

                            if (key === 'ref' && val && typeof val === 'object' && 'name' in (val as any)) {
                                propsString += ` data-ref="${(val as any).name}"`;
                                continue;
                            }

                            if (val && typeof (val as any).get === 'function') {
                                const s = val as Signal<any>;
                                stateDeps.push(s.id);
                                bindAttrs.push(`${key}:${s.id}`);
                                propsString += ` ${key}="${s.get()}"`;
                            } else {
                                propsString += ` ${key}="${val}"`;
                            }
                        }
                    }

                    if (handlerIds.length > 0) propsString += ` data-handler="${handlerIds.join(' ')}"`;
                    if (bindAttrs.length > 0) propsString += ` data-bind-attr="${bindAttrs.join(' ')}"`;
                    if (stateDeps.length > 0) propsString += ` data-state-deps="${stateDeps.join(' ')}"`; // Note: children deps not tracked here yet, only attrs.
                    // ssr.ts tracks children deps by mapping children first.
                    // In streaming, we can't look ahead at children to know if they depend on state to set attribute on parent.
                    // This is a limitation of streaming without buffering children.
                    // `data-state-deps` on parent is useful for re-rendering parent?
                    // Usually we bind text nodes directly.
                    // So missing `data-state-deps` for children text nodes is fine.

                    yield `<${tag}${propsString}>`;

                    if (node.children) {
                        for (const child of node.children.flat()) {
                            yield* renderNodeGen(child, parentId);
                        }
                    }

                    yield `</${tag}>`;
                    return;
                }

                if (Array.isArray(node)) {
                    for (const child of node) {
                        yield* renderNodeGen(child, parentId);
                    }
                }
            }

            // Start Rendering
            // We can push small chunks or buffer?
            // Writer.write takes Uint8Array.

            for (const chunk of renderNodeGen({ tag: RootComponent, props, children: [] }, null)) {
                await writer.write(encode(chunk));
            }

            // Serialize State at the end
            const stateJson = JSON.stringify({
                signals: Object.fromEntries(
                    Array.from(StateRegistry.entries()).map(([id, s]) => [id, { value: s.get(), cid: s.ownerCid }])
                ),
                contexts: Object.fromEntries(ctx.contexts),
                tree: Object.fromEntries(ctx.tree)
            });

            const handlersJson = JSON.stringify(
                Object.fromEntries(Array.from(ctx.handlers.entries()).map(([id, def]) => [id, def.fnString]))
            );

            const templatesJson = JSON.stringify(
                ctx.templates ? Object.fromEntries(ctx.templates) : {}
            );

            const actionsJson = JSON.stringify(getAllActionNames());

            await writer.write(encode(`<script id="__STATE__" type="application/json">${stateJson}</script>`));
            await writer.write(encode(`<script id="__HANDLERS__" type="application/json">${handlersJson}</script>`));
            await writer.write(encode(`<script id="__TEMPLATES__" type="application/json">${templatesJson}</script>`));
            await writer.write(encode(`<script id="__ACTIONS__" type="application/json">${actionsJson}</script>`));

            await writer.close();

        } catch (e) {
            console.error("Stream Error", e);
            await writer.abort(e);
        }
    })();

    return readable;
}
