
import { component, getRenderContext } from "./component.ts";
import { Signal } from "./signals.ts";

export const For = component("For", (props: { each: Signal<any[]> | any[], children: any }) => {
    const childFn = Array.isArray(props.children) ? props.children[0] : props.children;

    const ctx = getRenderContext();
    if (ctx && ctx.activeComponentId) {
        const fnString = childFn.toString();
        if (!ctx.templates) ctx.templates = new Map();
        ctx.templates.set(ctx.activeComponentId, fnString);
    }

    const items = Array.isArray(props.each) ? props.each : (props.each as any).get();
    return items.map((item: any, i: number) => childFn(item, i));
});

export const Show = component("Show", (props: { when: Signal<boolean> | boolean, children: any }) => {
    const childFn = Array.isArray(props.children) ? props.children[0] : props.children;

    const ctx = getRenderContext();
    if (ctx && ctx.activeComponentId) {
        // Expect children to be a function for serialization
        if (typeof childFn === 'function') {
             const fnString = childFn.toString();
             if (!ctx.templates) ctx.templates = new Map();
             ctx.templates.set(ctx.activeComponentId, fnString);
        }
    }

    const condition = typeof props.when === 'boolean' ? props.when : (props.when as any).get();

    if (condition) {
        return typeof childFn === 'function' ? childFn() : childFn;
    }
    return null;
});

export const ErrorBoundary = component("ErrorBoundary", (props: { fallback: any, children: any }) => {
    return props.children;
});

export const Suspense = component("Suspense", (props: { fallback: any, children: any }) => {
    return props.children;
});
