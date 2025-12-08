
import htm from "https://esm.sh/htm@3.1.1";
import { ComponentDef, RenderContext, setRenderContext, HandlerDef, getComponent } from "../core/component.ts";
import { Signal, StateRegistry } from "../core/signals.ts";
import { For } from "../core/structure.ts";
import { getAllActionNames } from "../core/server.ts";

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

        let result;
        try {
            if (compDef.name === 'ErrorBoundary') {
                ctx.errorBoundaries?.push({ fallback: componentProps.fallback });
            }
            result = compDef.fn(componentProps);
        } catch (e) {
            console.error(`Component ${compDef.name} Error:`, e);
            if (ctx.errorBoundaries && ctx.errorBoundaries.length > 0) {
                result = ctx.errorBoundaries[ctx.errorBoundaries.length - 1].fallback;
            } else {
                throw e;
            }
        }

        let rendered = '';
        try {
            rendered = renderNode(result, cid);
        } catch (e) {
             console.error(`Render Error in ${compDef.name}:`, e);
             if (ctx.errorBoundaries && ctx.errorBoundaries.length > 0) {
                 const fallback = ctx.errorBoundaries[ctx.errorBoundaries.length - 1].fallback;
                 rendered = renderNode(fallback, cid);
             } else {
                 throw e;
             }
        }

        if (compDef.name === 'ErrorBoundary') {
            ctx.errorBoundaries?.pop();
        }

        ctx.componentStack.pop();
        ctx.activeComponentId = prevActive;

        const isElement = result && typeof result === 'object' && 'tag' in result && typeof result.tag === 'string';
        const isSpecial = compDef.name === 'For' || compDef.name === 'Show' || compDef.name === 'ErrorBoundary';

        if (isElement && !isSpecial) {
             result.props = { ...(result.props || {}), 'data-cid': cid };
             return renderNode(result, cid);
        }

        let structAttr = '';
        if (compDef.name === 'For') {
            const signal = (componentProps.each && typeof componentProps.each.get === 'function')
                ? componentProps.each
                : null;
            if (signal) structAttr = ` data-struct="for:${signal.id}"`;
        } else if (compDef.name === 'Show') {
            const signal = (componentProps.when && typeof componentProps.when.get === 'function')
                ? componentProps.when
                : null;
            if (signal) structAttr = ` data-struct="show:${signal.id}"`;
        }

        return `<div style="display:contents" data-cid="${cid}"${structAttr}>${rendered}</div>`;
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

              if (key === 'ref' && val && typeof val === 'object' && 'name' in val) {
                  propsString += ` data-ref="${val.name}"`;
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

  // Inject Styles if we found any (simple injection into head)
  let finalHtml = htmlOutput;
  if (ctx.styles && ctx.styles.size > 0) {
      const styleBlock = `<style id="__STYLES__">${Array.from(ctx.styles).join('\n')}</style>`;
      if (finalHtml.includes('</head>')) {
          finalHtml = finalHtml.replace('</head>', `${styleBlock}</head>`);
      } else {
          // Fallback
          finalHtml = `${styleBlock}${finalHtml}`;
      }
  }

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

  const templatesJson = JSON.stringify(
      ctx.templates ? Object.fromEntries(ctx.templates) : {}
  );

  // Serialize all registered actions so client knows they exist
  const actionsJson = JSON.stringify(getAllActionNames());

  return `${finalHtml}
<script id="__STATE__" type="application/json">${stateJson}</script>
<script id="__HANDLERS__" type="application/json">${handlersJson}</script>
<script id="__TEMPLATES__" type="application/json">${templatesJson}</script>
<script id="__ACTIONS__" type="application/json">${actionsJson}</script>`;
}
