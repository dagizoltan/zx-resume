
import { ComponentDef, RenderContext, setRenderContext, getComponent } from "../core/component.ts";
import { Signal, StateRegistry } from "../core/signals.ts";
import { getAllActionNames } from "../core/server.ts";

const encoder = new TextEncoder();
function encode(str: string) {
    return encoder.encode(str);
}

export function renderToStream(RootComponent: ComponentDef, props: any = {}): ReadableStream {
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();

    const ctx: RenderContext = {
        activeComponentId: null,
        componentStack: [],
        handlers: new Map(),
        contexts: new Map(),
        actions: new Set(),
        styles: new Set(),
        tree: new Map(),
        errorBoundaries: [],
        suspenseBoundaries: [],
        counters: {
            component: 0,
            handler: 0,
            context: 0
        },
        templates: new Map()
    };

    // Pending Suspense Tasks
    const pendingTasks: Promise<void>[] = [];

    (async () => {
        try {
            setRenderContext(ctx);
            const rootId = `c${++ctx.counters.component}`;

            async function* renderNodeGen(node: any, parentId: string | null): AsyncGenerator<string> {
                if (node === null || node === undefined) return;
                if (typeof node === 'string' || typeof node === 'number') {
                    yield String(node);
                    return;
                }
                if (typeof node === 'boolean') return;

                if (node && typeof (node as any).get === 'function') {
                    const s = node as Signal<any>;
                    yield `<!--state:${s.id}-->${s.get()}`;
                    return;
                }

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

                    let result;
                    try {
                        if (compDef.name === 'ErrorBoundary') {
                            ctx.errorBoundaries?.push({ fallback: componentProps.fallback });
                        }

                        // Handle Suspense Logic
                        if (compDef.name === 'Suspense') {
                            const suspenseId = `suspense-${cid}`;
                            yield `<div id="${suspenseId}" style="display: contents">`;
                            // Render fallback
                            yield* renderNodeGen(componentProps.fallback, cid);
                            yield `</div>`;

                            // Schedule children render in background
                            const task = async () => {
                                let buffer = "";
                                // Create a separate iterator for children
                                // Note: we share `ctx`. This is a race condition risk in real apps
                                // but for this prototype we assume signals/tree appendage works out.
                                // We might need to correct `activeComponentId` if it relies on stack?
                                // But stack is for `useContext` etc.
                                // If children are async, they might access `ctx`.

                                // Proper isolation requires forking context or restoring it.
                                // For now, we just run it.
                                try {
                                    // Use a fresh generator instance
                                    for await (const chunk of renderNodeGen(componentProps.children, cid)) {
                                        buffer += chunk;
                                    }

                                    const script = `<template id="${suspenseId}-content">${buffer}</template><script>
                                    (function(){
                                        var s = document.getElementById('${suspenseId}');
                                        var c = document.getElementById('${suspenseId}-content');
                                        if (s && c) {
                                            s.innerHTML = c.innerHTML;
                                        }
                                    })();
                                    </script>`;
                                    await writer.write(encode(script));
                                } catch (e) {
                                    console.error(`Suspense task error`, e);
                                    // Should render fallback (already done) or error boundary?
                                }
                            };
                            pendingTasks.push(task());

                            ctx.componentStack.pop();
                            ctx.activeComponentId = prevActive;
                            return;
                        }

                        // Execute component
                        // We wrap in try-catch to catch Promises (for Suspense) or Errors
                        try {
                            result = compDef.fn(componentProps);
                            if (result instanceof Promise) {
                                result = await result;
                            }
                        } catch (e) {
                            if (e instanceof Promise) {
                                // Suspense mechanism: Component threw a promise (data loading).
                                // We await the promise, then RE-EXECUTE the component.
                                await e;
                                result = compDef.fn(componentProps);
                                if (result instanceof Promise) {
                                    result = await result;
                                }
                            } else {
                                throw e;
                            }
                        }

                    } catch (e) {
                        console.error(`Error in ${compDef.name}`, e);
                        if (ctx.errorBoundaries && ctx.errorBoundaries.length > 0) {
                            result = ctx.errorBoundaries[ctx.errorBoundaries.length - 1].fallback;
                        } else {
                            // If we are inside the Suspense task, this throw will be caught by task.
                            throw e;
                        }
                    }

                    if (compDef.name === 'ErrorBoundary') ctx.errorBoundaries?.pop();

                    // Render result
                    const isElement = result && typeof result === 'object' && 'tag' in result && typeof result.tag === 'string';
                    const isSpecial = compDef.name === 'For' || compDef.name === 'Show' || compDef.name === 'Suspense' || compDef.name === 'ErrorBoundary';

                    if (isElement && !isSpecial) {
                        result.props = { ...(result.props || {}), 'data-cid': cid };
                        yield* renderNodeGen(result, cid);
                    } else {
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
                    let propsString = '';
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

                    let handlerIds: string[] = [];
                    let stateDeps: string[] = [];
                    let bindAttrs: string[] = [];

                    // Re-run loop to capture arrays correctly (I shadowed vars above, cleaner to move decl up)
                    // ... Actually I shadowed them inside `if`.
                    // Let's reset.
                    handlerIds = []; stateDeps = []; bindAttrs = [];
                    propsString = '';

                    if (props) {
                        for (const [key, val] of Object.entries(props)) {
                            if (key.startsWith('on') && typeof val === 'string') {
                                handlerIds.push(`${val}:${key.slice(2).toLowerCase()}`);
                                continue;
                            }
                            if (key === 'children') continue;
                            if (key === 'ref' && typeof val === 'object') {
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
            for await (const chunk of renderNodeGen({ tag: RootComponent, props, children: [] }, null)) {
                await writer.write(encode(chunk));
            }

            // Wait for Suspense Tasks
            await Promise.all(pendingTasks);

            // Serialize State at the end
            // ... (Styles, State, etc.) ...

            let extraHtml = "";
            if (ctx.styles && ctx.styles.size > 0) {
                extraHtml += `<script>
                    var style = document.createElement('style');
                    style.innerHTML = \`${Array.from(ctx.styles).join(' ')}\`;
                    document.head.appendChild(style);
                </script>`;
            }
            // Note: Styles injected via script because head is already sent.

            const stateJson = JSON.stringify({
                signals: Object.fromEntries(
                    Array.from(StateRegistry.entries()).map(([id, s]) => [id, { value: s.get(), cid: s.ownerCid }])
                ),
                contexts: Object.fromEntries(ctx.contexts),
                tree: Object.fromEntries(ctx.tree)
            });
            const handlersJson = JSON.stringify(Object.fromEntries(Array.from(ctx.handlers.entries()).map(([id, def]) => [id, def.fnString])));
            const templatesJson = JSON.stringify(ctx.templates ? Object.fromEntries(ctx.templates) : {});
            const actionsJson = JSON.stringify(getAllActionNames());

            await writer.write(encode(extraHtml));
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
