
import { Signal, signal as createSignal, Computed, computed as createComputed } from "./signals.ts";

// --- Types ---

export type ComponentFn = (props: any) => any;

export type ComponentDef = {
  name: string;
  fn: ComponentFn;
};

export type HandlerDef = {
  id: string;
  fn: Function;
  fnString: string;
};

export type ContextDef<T> = {
  id: string;
  name: string;
  defaultValue: T;
  Provider: ComponentDef;
};

export type RenderContext = {
  activeComponentId: string | null;
  componentStack: string[];
  handlers: Map<string, HandlerDef>;
  contexts: Map<string, { value: any; providedBy: string; name: string }>;
  actions: Set<string>; // Set of registered action names to serialize availability
  styles?: Set<string>; // CSS rules collected during render
  tree: Map<string, { parent: string | null; children: string[] }>;
  errorBoundaries?: { fallback: any }[];
  suspenseBoundaries?: { id: string; pending: Promise<any>[] }[];
  // Counters for this render pass
  counters: {
      component: number;
      handler: number;
      context: number;
  };
  templates?: Map<string, string>; // ID -> FunctionString
};

// --- Globals ---

let currentRenderContext: RenderContext | null = null;

export function setRenderContext(ctx: RenderContext | null) {
  currentRenderContext = ctx;
}

export function getRenderContext(): RenderContext | null {
  return currentRenderContext;
}

// --- Component Registry ---

const ComponentRegistry = new Map<string, ComponentDef>();

export function getComponent(name: string): ComponentDef | undefined {
  return ComponentRegistry.get(name);
}

export function component(name: string, fn: ComponentFn): ComponentDef {
  const def = { name, fn };
  ComponentRegistry.set(name, def);
  return def;
}

// --- State Primitives ---

export function state<T>(name: string, initialValue: T): Signal<T> {
  const ctx = getRenderContext();
  if (ctx && ctx.activeComponentId) {
      const id = `${ctx.activeComponentId}.${name}`;
      return createSignal(id, initialValue);
  } else {
      throw new Error("state() must be called within a component during render");
  }
}

export function globalState<T>(name: string, initialValue: T): Signal<T> {
    return createSignal(name, initialValue);
}

export function computed<T>(name: string, fn: () => T): Computed<T> {
    const ctx = getRenderContext();
    if (ctx && ctx.activeComponentId) {
        const id = `${ctx.activeComponentId}.${name}`;
        return createComputed(id, fn);
    }
    throw new Error("computed() must be called within a component");
}


// --- Handler System ---

export function handler(fn: Function): string {
  if (!currentRenderContext) {
    throw new Error("Handlers can only be defined during rendering");
  }

  const id = `h${++currentRenderContext.counters.handler}`;
  const fnString = fn.toString();

  currentRenderContext.handlers.set(id, {
    id,
    fn,
    fnString
  });

  return id;
}

// --- Context System ---

// Global context counter for Context DEFINITIONS (not instances)
// Context definitions are static/module level usually.
let contextDefCounter = 0;

export function createContext<T>(name: string, defaultValue: T): ContextDef<T> {
  const id = `ctx${++contextDefCounter}`;

  const Provider = component(`${name}.Provider`, (props: { value: T, children: any }) => {
     if (currentRenderContext && currentRenderContext.activeComponentId) {
         currentRenderContext.contexts.set(id, {
             value: props.value,
             providedBy: currentRenderContext.activeComponentId,
             name: name
         });
         return props.children;
     }
     return props.children;
  });

  return {
    id,
    name,
    defaultValue,
    Provider
  };
}

export function useContext<T>(context: ContextDef<T>): Signal<T> {
  if (currentRenderContext) {
       const ctxData = currentRenderContext.contexts.get(context.id);
       const val = ctxData ? ctxData.value : context.defaultValue;
       if (val && typeof val.get === 'function') {
           return val;
       }
       return createSignal(`derived-${context.id}`, val);
  }
  return createSignal(`empty-${context.id}`, context.defaultValue);
}

// --- Refs ---

export function useRef(name: string): { name: string } {
    return { name };
}

export function resetComponentSystem() {
    contextDefCounter = 0;
    ComponentRegistry.clear();
}
