
import htm from "https://esm.sh/htm@3.1.1";
import { ComponentDef, RenderContext, setRenderContext, HandlerDef, getComponent } from "../core/component.ts";
import { Signal, StateRegistry } from "../core/signals.ts";

// --- VNode Definitions ---

type VNode = {
  tag: string | ComponentDef;
  props: Record<string, any> | null;
  children: any[];
};

function h(tag: string | ComponentDef, props: Record<string, any> | null, ...children: any[]): VNode {
  return { tag, props, children: children.flat() };
}

export const html = htm.bind(h);

// --- SSR Implementation ---

export function renderToString(RootComponent: ComponentDef, props: any = {}): string {
  // 1. Initialize Context
  const ctx: RenderContext = {
    activeComponentId: null,
    componentStack: [],
    handlers: new Map(),
    contexts: new Map(),
    tree: new Map(),
    counters: {
        component: 0,
        handler: 0,
        context: 0
    }
  };
  setRenderContext(ctx);

  // 2. Render Tree (Recursive)
  const rootId = `c${++ctx.counters.component}`;

  function renderNode(node: any, parentId: string | null): string {
    if (node === null || node === undefined) return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (typeof node === 'boolean') return '';

    if (node && typeof node.get === 'function' && typeof node.subscribe === 'function') {
        const s = node as Signal<any>;
        return `<!--state:${s.id}-->${s.get()}`;
    }

    const vnode = node as VNode;

    // Resolve Component by Name if tag is a string
    let tag = vnode.tag;
    if (typeof tag === 'string') {
        const comp = getComponent(tag);
        if (comp) {
            tag = comp;
        }
    }

    // Component
    if (typeof tag === 'object' && 'fn' in tag) {
        const compDef = tag as ComponentDef;
        const cid = parentId === null ? rootId : `c${++ctx.counters.component}`;

        ctx.tree.set(cid, {
            parent: parentId,
            children: []
        });
        if (parentId) {
            const parentNode = ctx.tree.get(parentId);
            if (parentNode) parentNode.children.push(cid);
        }

        const prevActive = ctx.activeComponentId;
        ctx.activeComponentId = cid;
        ctx.componentStack.push(cid);

        const componentProps = vnode.props || {};
        componentProps.children = vnode.children;

        const result = compDef.fn(componentProps);

        const rendered = renderNode(result, cid);

        ctx.componentStack.pop();
        ctx.activeComponentId = prevActive;

        // If the result is an element, we inject data-cid.
        // We need to re-parse the result VNode (if it is one) to inject.
        // renderNode calls renderElement, so we can't easily inject *after* rendering string.
        // We should check `result` before recursive call?
        // No, `renderNode` handles recursion.

        // Strategy: Wrap in display:contents if we can't inject.
        // But if `result` is a VNode with a string tag (HTML element), we can inject.

        if (result && typeof result === 'object' && 'tag' in result) {
             // It's a VNode.
             // We can assume renderNode will handle it.
             // BUT we need to pass `cid` down?
             // Actually, `renderNode` takes `parentId`.
             // The child element itself belongs to `cid`.
             // `renderElement` takes `cid`.

             // Wait, `renderNode` logic for Element:
             // `return renderElement(..., parentId)`
             // If we are inside a component, `parentId` is that component's ID.
             // So `data-cid` should be `cid`.

             // So `renderNode(result, cid)` does:
             // -> `renderElement(..., cid)`
             // And `renderElement` should inject `data-cid` if it matches the current component's root?
             // No, `renderElement` injects attrs.

             // We can modify `result` props to include `data-cid`.
             if (typeof result.tag === 'string') {
                 result.props = { ...(result.props || {}), 'data-cid': cid };
                 return renderNode(result, cid);
             }
        }

        return `<div style="display:contents" data-cid="${cid}">${renderNode(result, cid)}</div>`;
    }

    // Standard HTML Element
    if (typeof tag === 'string') {
        return renderElement(tag, vnode.props, vnode.children, parentId);
    }

    // Array (Fragment)
    if (Array.isArray(vnode)) {
        return vnode.map(child => renderNode(child, parentId)).join('');
    }

    return '';
  }

  function renderElement(tag: string, props: any, children: any[], cid: string | null): string {
      let propsString = '';
      let handlerIds: string[] = [];
      let stateDeps: string[] = [];
      let bindAttrs: string[] = [];

      if (props) {
          for (const [key, val] of Object.entries(props)) {
              if (key.startsWith('on') && typeof val === 'string') {
                  const eventName = key.slice(2).toLowerCase();
                  handlerIds.push(`${val}:${eventName}`);
                  continue;
              }

              if (key === 'children') continue;

              if (val && typeof (val as any).get === 'function') {
                  // Reactive Attribute
                  const s = val as Signal<any>;
                  stateDeps.push(s.id);
                  bindAttrs.push(`${key}:${s.id}`);
                  propsString += ` ${key}="${s.get()}"`;
              } else {
                  propsString += ` ${key}="${val}"`;
              }
          }
      }

      if (handlerIds.length > 0) {
          propsString += ` data-handler="${handlerIds.join(' ')}"`;
      }

      if (bindAttrs.length > 0) {
          propsString += ` data-bind-attr="${bindAttrs.join(' ')}"`;
      }

      const childrenString = children.map(c => {
           if (c && typeof c.get === 'function') {
              stateDeps.push(c.id);
           }
           return renderNode(c, cid);
      }).join('');

      if (stateDeps.length > 0) {
           propsString += ` data-state-deps="${stateDeps.join(' ')}"`;
      }

      return `<${tag}${propsString}>${childrenString}</${tag}>`;
  }

  const htmlOutput = renderNode({ tag: RootComponent, props, children: [] }, null);

  const stateJson = JSON.stringify({
      signals: Object.fromEntries(
          Array.from(StateRegistry.entries()).map(([id, s]) => [id, { value: s.get(), cid: s.ownerCid }])
      ),
      contexts: Object.fromEntries(ctx.contexts),
      tree: Object.fromEntries(ctx.tree)
  });

  const handlersJson = JSON.stringify(
      Object.fromEntries(
          Array.from(ctx.handlers.entries()).map(([id, def]) => [id, def.fnString])
      )
  );

  return `${htmlOutput}
<script id="__STATE__" type="application/json">${stateJson}</script>
<script id="__HANDLERS__" type="application/json">${handlersJson}</script>`;
}
