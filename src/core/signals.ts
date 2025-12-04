// src/core/signals.ts

import { getRenderContext } from "./component.ts";

// Global subscriber stack for dependency tracking
const contextStack: Set<any>[] = [];

// Batching globals
let batchDepth = 0;
const pendingEffects = new Set<Subscriber | Computed<any>>();

export function batch(fn: () => void) {
  batchDepth++;
  try {
    fn();
  } finally {
    batchDepth--;
    if (batchDepth === 0) {
      flushPendingEffects();
    }
  }
}

function flushPendingEffects() {
  const effects = new Set(pendingEffects);
  pendingEffects.clear();
  for (const sub of effects) {
     if ('update' in sub) {
       sub.update();
     } else {
       sub.recompute();
     }
  }
}

export type Subscriber = {
  update: () => void;
  id?: string;
};

export type Signal<T> = {
  id: string;
  get: () => T;
  set: (newValue: T | ((prev: T) => T)) => void;
  subscribe: (sub: Subscriber | Computed<any>) => void;
  _subscribers: Set<Subscriber | Computed<any>>;
  ownerCid?: string | null;
};

export type Computed<T> = {
  id: string;
  get: () => T;
  subscribe: (sub: Subscriber) => void;
  recompute: () => T;
  _subscribers: Set<Subscriber>;
  ownerCid?: string | null;
};

// Registry to keep track of all signals for serialization
export const StateRegistry = new Map<string, Signal<any> | Computed<any>>();

export function resetRegistry() {
  StateRegistry.clear();
  pendingEffects.clear();
  batchDepth = 0;
}

export function signal<T>(id: string, initialValue: T): Signal<T> {
  if (StateRegistry.has(id)) {
    return StateRegistry.get(id) as Signal<T>;
  }

  let value = initialValue;
  const subscribers = new Set<Subscriber | Computed<any>>();
  const ctx = getRenderContext();
  const ownerCid = ctx ? ctx.activeComponentId : null;

  const get = () => {
    const currentContext = contextStack[contextStack.length - 1];
    if (currentContext) {
      currentContext.add(s);
    }
    return value;
  };

  const set = (newValue: T | ((prev: T) => T)) => {
    if (typeof newValue === 'function') {
      value = (newValue as Function)(value);
    } else {
      value = newValue;
    }
    notify();
  };

  const notify = () => {
    const subs = new Set(subscribers);
    for (const sub of subs) {
      if (batchDepth > 0) {
        pendingEffects.add(sub);
      } else {
        if ('update' in sub) {
          sub.update();
        } else {
          sub.recompute();
        }
      }
    }
  };

  const subscribe = (sub: Subscriber | Computed<any>) => {
    subscribers.add(sub);
  };

  const s: Signal<T> = { id, get, set, subscribe, _subscribers: subscribers, ownerCid };
  StateRegistry.set(id, s);
  return s;
}

export function computed<T>(id: string, fn: () => T): Computed<T> {
   if (StateRegistry.has(id)) {
      return StateRegistry.get(id) as Computed<T>;
   }

   let value: T;
   const subscribers = new Set<Subscriber>();
   const dependencies = new Set<Signal<any>>();
   const ctx = getRenderContext();
   const ownerCid = ctx ? ctx.activeComponentId : null;

   const recompute = () => {
     for (const dep of dependencies) {
       dep._subscribers.delete(c);
     }
     dependencies.clear();

     contextStack.push(dependencies);
     try {
       value = fn();
     } finally {
       contextStack.pop();
     }

     for (const dep of dependencies) {
       dep.subscribe(c);
     }

     notify();
     return value;
   };

   const notify = () => {
      const subs = new Set(subscribers);
      for (const sub of subs) {
          if (batchDepth > 0) {
              pendingEffects.add(sub);
          } else {
              sub.update();
          }
      }
   };

   const get = () => {
     const currentContext = contextStack[contextStack.length - 1];
     if (currentContext) {
       currentContext.add(c);
     }
     return value;
   };

   const subscribe = (sub: Subscriber) => {
     subscribers.add(sub);
   };

   const c: Computed<T> = { id, get, subscribe, recompute, _subscribers: subscribers, ownerCid };

   // Initial compute
   recompute();

   StateRegistry.set(id, c);
   return c;
}

export function createResource<T>(id: string, fetcher: () => Promise<T>): { data: Signal<T | undefined>, loading: Signal<boolean>, error: Signal<any> } {
    const data = signal<T | undefined>(`${id}.data`, undefined);
    const loading = signal<boolean>(`${id}.loading`, true);
    const error = signal<any>(`${id}.error`, null);

    // We initiate fetch immediately?
    // In SSR, we might want to await it?
    // For now, let's assume client-side fetch or simple SSR support (fire and forget).
    // Better: if we are in SSR, we might want to pause rendering?
    // "Suspense" is hard.
    // Let's implement fire-and-forget for now, assuming client fetch.

    fetcher()
        .then(val => {
            batch(() => {
                data.set(val);
                loading.set(false);
            });
        })
        .catch(err => {
            batch(() => {
                error.set(err);
                loading.set(false);
            });
        });

    return { data, loading, error };
}
