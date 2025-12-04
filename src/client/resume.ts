
import { Signal, StateRegistry, signal } from "../core/signals.ts";

let isInitialized = false;

type SerializedState = {
  signals: Record<string, { value: any; cid: string }>;
  contexts: Record<string, any>;
  tree: Record<string, any>;
};

type SerializedHandlers = Record<string, string>;

export function resume() {
  if (isInitialized) return;
  isInitialized = true;

  const stateScript = document.getElementById("__STATE__");
  const handlerScript = document.getElementById("__HANDLERS__");

  if (!stateScript || !handlerScript) return;

  const state: SerializedState = JSON.parse(stateScript.textContent || "{}");
  const handlers: SerializedHandlers = JSON.parse(handlerScript.textContent || "{}");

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

  // 1. Bind Signals to DOM (Text Nodes)
  const iterator = document.createNodeIterator(document.body, NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_ELEMENT);
  let currentNode: Node | null;

  while (currentNode = iterator.nextNode()) {
      if (currentNode.nodeType === Node.COMMENT_NODE) {
          const content = currentNode.textContent || "";
          if (content.startsWith("state:")) {
              const signalId = content.split(":")[1];
              const s = StateRegistry.get(signalId) as Signal<any>;
              if (s) {
                  let targetTextNode = currentNode.nextSibling;
                  if (!targetTextNode || targetTextNode.nodeType !== Node.TEXT_NODE) {
                      targetTextNode = document.createTextNode(String(s.get()));
                      currentNode.parentNode?.insertBefore(targetTextNode, currentNode.nextSibling);
                  }
                  s.subscribe({
                      update: () => {
                          if (targetTextNode) targetTextNode.textContent = String(s.get());
                      }
                  });
              }
          }
      }

      // 2. Bind Signals to Attributes
      if (currentNode.nodeType === Node.ELEMENT_NODE) {
          const el = currentNode as HTMLElement;
          const bindAttr = el.getAttribute("data-bind-attr");

          if (bindAttr) {
              // Format: "class:s1 disabled:s2"
              const bindings = bindAttr.split(" ");
              for (const binding of bindings) {
                  const [attrName, signalId] = binding.split(":");
                  const s = StateRegistry.get(signalId) as Signal<any>;
                  if (s) {
                      // Initial check? (already rendered by SSR)
                      s.subscribe({
                          update: () => {
                              // Update attribute
                              // Handle specific cases like 'value', 'checked' if needed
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

  // Attach common events
  ["click", "input", "change", "submit", "keydown"].forEach(evt => {
      document.body.addEventListener(evt, rootListener);
  });
}
