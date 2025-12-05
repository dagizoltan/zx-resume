
import { Signal, StateRegistry, signal } from "../core/signals.ts";
import { html } from "./render.ts";
import { initWebSocket } from "../core/realtime.ts";

let isInitialized = false;

type SerializedState = {
  signals: Record<string, { value: any; cid: string }>;
  contexts: Record<string, { value: any; providedBy: string; name: string }>;
  tree: Record<string, any>;
};

type SerializedHandlers = Record<string, string>;
type SerializedTemplates = Record<string, string>;
type SerializedActions = string[];

export function resume() {
  if (isInitialized) return;
  isInitialized = true;

  const handlerMap = new Map<string, Function>();
  const templateMap = new Map<string, Function>();
  let refsRegistry = new Map<string, Record<string, HTMLElement>>();
  let stateTree: Record<string, any> = {};
  let stateContexts: Record<string, any> = {};
  let availableActions = new Set<string>();

  function parseScripts(doc: Document) {
      const stateScript = doc.getElementById("__STATE__");
      const handlerScript = doc.getElementById("__HANDLERS__");
      const templateScript = doc.getElementById("__TEMPLATES__");
      const actionScript = doc.getElementById("__ACTIONS__");

      if (actionScript) {
          const actions: SerializedActions = JSON.parse(actionScript.textContent || "[]");
          actions.forEach(a => availableActions.add(a));
      }

      if (stateScript) {
          const state: SerializedState = JSON.parse(stateScript.textContent || "{}");
          stateTree = state.tree;
          stateContexts = state.contexts;

          for (const [id, data] of Object.entries(state.signals)) {
              if (!StateRegistry.has(id)) {
                  const s = signal(id, data.value);
                  s.ownerCid = data.cid;
              }
          }
      }

      if (handlerScript) {
          const handlers = JSON.parse(handlerScript.textContent || "{}");
          for (const [id, fnString] of Object.entries(handlers)) {
              if (!handlerMap.has(id)) {
                  try {
                      const fn = new Function("return " + fnString)();
                      handlerMap.set(id, fn);
                  } catch (e) {
                      console.error(`Failed to hydrate handler ${id}`, e);
                  }
              }
          }
      }

      if (templateScript) {
          const templates = JSON.parse(templateScript.textContent || "{}");
          for (const [id, fnString] of Object.entries(templates)) {
              if (!templateMap.has(id)) {
                  try {
                      const wrapper = new Function("html", "return " + fnString);
                      const templateFn = wrapper(html);
                      templateMap.set(id, templateFn);
                  } catch (e) {
                      console.error(`Failed to hydrate template ${id}`, e);
                  }
              }
          }
      }
  }

  function bindNodes(root: Node) {
      const iterator = document.createNodeIterator(root, NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_ELEMENT);
      let currentNode: Node | null;

      const nodesToProcess: Node[] = [];
      while (currentNode = iterator.nextNode()) {
          nodesToProcess.push(currentNode);
      }

      for (const node of nodesToProcess) {
          if (node.nodeType === Node.COMMENT_NODE) {
              const content = node.textContent || "";
              if (content.startsWith("state:")) {
                  const signalId = content.split(":")[1];
                  const s = StateRegistry.get(signalId) as Signal<any>;
                  if (s) {
                      let targetTextNode = node.nextSibling;
                      if (!targetTextNode || targetTextNode.nodeType !== Node.TEXT_NODE) {
                          targetTextNode = document.createTextNode(String(s.get()));
                          node.parentNode?.insertBefore(targetTextNode, node.nextSibling);
                      }
                      s.subscribe({
                          update: () => {
                              if (targetTextNode) targetTextNode.textContent = String(s.get());
                          }
                      });
                  }
              }
          }

          if (node.nodeType === Node.ELEMENT_NODE) {
              const el = node as HTMLElement;

              const refName = el.getAttribute("data-ref");
              if (refName) {
                  const cid = el.closest('[data-cid]')?.getAttribute('data-cid');
                  if (cid) {
                      if (!refsRegistry.has(cid)) refsRegistry.set(cid, {});
                      refsRegistry.get(cid)![refName] = el;
                  }
              }

              const bindAttr = el.getAttribute("data-bind-attr");
              if (bindAttr) {
                  const bindings = bindAttr.split(" ");
                  for (const binding of bindings) {
                      const [attrName, signalId] = binding.split(":");
                      const s = StateRegistry.get(signalId) as Signal<any>;
                      if (s) {
                          s.subscribe({
                              update: () => {
                                  if (attrName === 'value' && 'value' in el) {
                                      (el as any).value = s.get();
                                  } else {
                                      el.setAttribute(attrName, String(s.get()));
                                  }
                              }
                          });
                      }
                  }
              }

              const structAttr = el.getAttribute("data-struct");
              if (structAttr) {
                  const [type, signalId] = structAttr.split(":");
                  const cid = el.getAttribute("data-cid");
                  const s = StateRegistry.get(signalId) as Signal<any>;

                  if (s && cid) {
                      const templateFn = templateMap.get(cid);
                      if (templateFn) {
                          s.subscribe({
                              update: () => {
                                  el.innerHTML = "";
                                  const val = s.get();
                                  let nodes: any = [];

                                  if (type === 'for' && Array.isArray(val)) {
                                      val.forEach((item, index) => {
                                          nodes.push(templateFn(item, index));
                                      });
                                  } else if (type === 'show' && val) {
                                      nodes.push(templateFn());
                                  }

                                  nodes.flat().forEach((n: any) => {
                                      if (n instanceof Node) el.appendChild(n);
                                  });
                              }
                          });
                      }
                  }
              }
          }
      }
  }

  // Initial Load
  parseScripts(document);
  bindNodes(document.body);

  // Real-time (Auto-connect if configured?)
  // For now, let user code call `initWebSocket` or we look for a meta tag?
  // Let's look for <meta name="ws-endpoint" content="...">
  const wsMeta = document.querySelector('meta[name="ws-endpoint"]');
  if (wsMeta) {
      initWebSocket(wsMeta.getAttribute("content") || "/ws");
  }

  // Navigation Logic
  async function navigate(url: string, push = true) {
      if (push) window.history.pushState({}, "", url);

      try {
          const res = await fetch(url);
          const text = await res.text();
          const parser = new DOMParser();
          const doc = parser.parseFromString(text, "text/html");

          parseScripts(doc);

          document.body.innerHTML = doc.body.innerHTML;

          refsRegistry = new Map();

          bindNodes(document.body);

      } catch (e) {
          console.error("Navigation failed", e);
          if (push) window.location.href = url;
      }
  }

  window.addEventListener("popstate", () => {
      navigate(window.location.href, false);
  });

  document.body.addEventListener("click", (e) => {
      const link = (e.target as HTMLElement).closest("a[data-link]");
      if (link) {
          e.preventDefault();
          const url = link.getAttribute("href");
          if (url) navigate(url);
      }
  });

  const rootListener = (e: Event) => {
      let target = e.target as HTMLElement | null;
      while (target && target !== document.body) {
          const handlerAttr = target.getAttribute("data-handler");
          if (handlerAttr) {
              const handlersDef = handlerAttr.split(" ");
              for (const h of handlersDef) {
                  const [hid, type] = h.split(":");
                  if (type === e.type) {
                      const handlerFn = handlerMap.get(hid);
                      if (handlerFn) {
                          let compEl = target;
                          let cid: string | null = null;
                          while (compEl && compEl !== document.body) {
                              if (compEl.hasAttribute("data-cid")) {
                                  cid = compEl.getAttribute("data-cid");
                                  break;
                              }
                              compEl = compEl.parentElement;
                          }

                          if (cid) {
                              const ctx = {
                                  state: new Proxy({}, {
                                      get: (target, prop) => {
                                          if (typeof prop === 'string') {
                                              const fullId = `${cid}.${prop}`;
                                              return StateRegistry.get(fullId);
                                          }
                                      }
                                  }),
                                  context: new Proxy({}, {
                                      get: (target, prop) => {
                                           if (typeof prop === 'string') {
                                               let currentId: string | null = cid;
                                               while (currentId) {
                                                   for (const [ctxId, data] of Object.entries(stateContexts)) {
                                                       if (data.providedBy === currentId) {
                                                           if (ctxId === prop || data.name === prop) {
                                                               if (data.value && typeof data.value === 'object' && data.value.id) {
                                                                    const s = StateRegistry.get(data.value.id);
                                                                    if (s) return s;
                                                               }
                                                               return data.value;
                                                           }
                                                       }
                                                   }
                                                   const node = stateTree[currentId];
                                                   currentId = node ? node.parent : null;
                                               }
                                               return undefined;
                                           }
                                      }
                                  }),
                                  refs: new Proxy({}, {
                                      get: (target, prop) => {
                                          if (typeof prop === 'string') {
                                              const refs = refsRegistry.get(cid!);
                                              return refs ? refs[prop] : undefined;
                                          }
                                      }
                                  }),
                                  actions: new Proxy({}, {
                                      get: (target, prop) => {
                                          if (typeof prop === 'string') {
                                              if (availableActions.has(prop)) {
                                                  return async (payload: any) => {
                                                      const res = await fetch(`/_action/${prop}`, {
                                                          method: 'POST',
                                                          headers: { 'Content-Type': 'application/json' },
                                                          body: JSON.stringify(payload)
                                                      });
                                                      if (!res.ok) throw new Error("Action failed");
                                                      return await res.json();
                                                  };
                                              }
                                          }
                                      }
                                  })
                              };
                              handlerFn(e, ctx);
                          }
                      }
                  }
              }
          }
          target = target.parentElement;
      }
  };

  ["click", "input", "change", "submit", "keydown", "keyup", "focus", "blur"].forEach(evt => {
      document.body.addEventListener(evt, rootListener);
  });
}
