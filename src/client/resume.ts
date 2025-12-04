
import { Signal, StateRegistry, signal } from "../core/signals.ts";
import { html } from "./render.ts"; // Client-side renderer

let isInitialized = false;

type SerializedState = {
  signals: Record<string, { value: any; cid: string }>;
  contexts: Record<string, any>;
  tree: Record<string, any>;
};

type SerializedHandlers = Record<string, string>;
type SerializedTemplates = Record<string, string>;

export function resume() {
  if (isInitialized) return;
  isInitialized = true;

  const stateScript = document.getElementById("__STATE__");
  const handlerScript = document.getElementById("__HANDLERS__");
  const templateScript = document.getElementById("__TEMPLATES__");

  if (!stateScript || !handlerScript) return;

  const state: SerializedState = JSON.parse(stateScript.textContent || "{}");
  const handlers: SerializedHandlers = JSON.parse(handlerScript.textContent || "{}");
  const templates: SerializedTemplates = templateScript ? JSON.parse(templateScript.textContent || "{}") : {};

  for (const [id, data] of Object.entries(state.signals)) {
      const s = signal(id, data.value);
      s.ownerCid = data.cid;
  }

  const handlerMap = new Map<string, Function>();
  for (const [id, fnString] of Object.entries(handlers)) {
      try {
          const fn = new Function("return " + fnString)();
          handlerMap.set(id, fn);
      } catch (e) {
          console.error(`Failed to hydrate handler ${id}`, e);
      }
  }

  const templateMap = new Map<string, Function>();
  for (const [id, fnString] of Object.entries(templates)) {
      try {
          // Templates (For children) are usually (item, index) => html...
          // We need `html` in scope if the string uses it.
          // The string is likely `(item) => html\`...\``.
          // If we evaluate it, `html` must be defined.
          // We can use a wrapper function that provides `html`.
          const wrapper = new Function("html", "return " + fnString);
          const templateFn = wrapper(html);
          templateMap.set(id, templateFn);
      } catch (e) {
          console.error(`Failed to hydrate template ${id}`, e);
      }
  }

  // 1. Bind Signals to DOM (Text Nodes)
  const iterator = document.createNodeIterator(document.body, NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_ELEMENT);
  let currentNode: Node | null;

  // We collect nodes to process to avoid iterator invalidation during DOM updates
  const nodesToProcess: Node[] = [];
  while (currentNode = iterator.nextNode()) {
      nodesToProcess.push(currentNode);
  }

  // Map to store refs: Cid -> { RefName -> Element }
  const refsRegistry = new Map<string, Record<string, HTMLElement>>();

  for (const node of nodesToProcess) {
      // Text Interpolation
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

      // Elements
      if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as HTMLElement;

          // Refs
          const refName = el.getAttribute("data-ref");
          if (refName) {
              const cid = el.closest('[data-cid]')?.getAttribute('data-cid');
              if (cid) {
                  if (!refsRegistry.has(cid)) refsRegistry.set(cid, {});
                  refsRegistry.get(cid)![refName] = el;
              }
          }

          // Attributes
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

          // Structural (For)
          const structAttr = el.getAttribute("data-struct");
          if (structAttr && structAttr.startsWith("for:")) {
              const signalId = structAttr.split(":")[1];
              const cid = el.getAttribute("data-cid"); // This is the component ID of <For>
              const s = StateRegistry.get(signalId) as Signal<any>;

              if (s && cid) {
                  const templateFn = templateMap.get(cid);
                  if (templateFn) {
                      s.subscribe({
                          update: () => {
                              el.innerHTML = "";

                              const newItems = s.get();
                              if (Array.isArray(newItems)) {
                                  newItems.forEach((item, index) => {
                                      const newNode = templateFn(item, index);
                                      if (newNode instanceof Node) {
                                          el.appendChild(newNode);
                                      } else if (Array.isArray(newNode)) {
                                          newNode.forEach(n => el.appendChild(n));
                                      }
                                  });
                              }
                          }
                      });
                  } else {
                      console.warn(`Template not found for cid ${cid}`);
                  }
              }
          }

          if (structAttr && structAttr.startsWith("show:")) {
              const signalId = structAttr.split(":")[1];
              const cid = el.getAttribute("data-cid");
              const s = StateRegistry.get(signalId) as Signal<any>;

              if (s && cid) {
                  const templateFn = templateMap.get(cid);
                  if (templateFn) {
                      s.subscribe({
                          update: () => {
                              el.innerHTML = "";
                              const shouldShow = s.get();
                              if (shouldShow) {
                                  const newNode = templateFn();
                                  if (newNode instanceof Node) {
                                      el.appendChild(newNode);
                                  } else if (Array.isArray(newNode)) {
                                      newNode.forEach(n => el.appendChild(n));
                                  }
                              }
                          }
                      });
                  }
              }
          }
      }
  }

  // 3. Global Event Delegation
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
                                           // Only partial context support for now (need serialization of component dependencies)
                                           return {};
                                      }
                                  }),
                                  refs: new Proxy({}, {
                                      get: (target, prop) => {
                                          if (typeof prop === 'string') {
                                              const refs = refsRegistry.get(cid!);
                                              return refs ? refs[prop] : undefined;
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
