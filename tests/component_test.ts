
import { component, handler, createContext, resetComponentSystem, setRenderContext } from "../src/core/component.ts";
import { assertEquals } from "https://deno.land/std@0.210.0/assert/mod.ts";

Deno.test("Component Registration", () => {
    resetComponentSystem();
    const C = component("TestComp", () => null);
    assertEquals(C.name, "TestComp");
});

Deno.test("Handler Registration", () => {
    resetComponentSystem();

    // Mock render context
    const mockCtx = {
        activeComponentId: "c1",
        componentStack: ["c1"],
        handlers: new Map(),
        contexts: new Map(),
        actions: new Set<string>(),
        styles: new Set<string>(),
        tree: new Map(),
        counters: {
            component: 0,
            handler: 0,
            context: 0
        }
    };
    setRenderContext(mockCtx);

    const hFn = function(e: any, ctx: any) { console.log("click"); };
    const hId = handler(hFn);

    assertEquals(hId, "h1");
    assertEquals(mockCtx.handlers.has("h1"), true);
    assertEquals(mockCtx.handlers.get("h1")?.fnString, hFn.toString());
});

Deno.test("Context Creation", () => {
    resetComponentSystem();
    const ThemeCtx = createContext("Theme", { dark: false });

    assertEquals(ThemeCtx.name, "Theme");
    assertEquals(ThemeCtx.id, "ctx1");
    assertEquals(ThemeCtx.defaultValue.dark, false);
});
