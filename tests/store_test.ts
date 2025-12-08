
import { assertEquals } from "https://deno.land/std@0.210.0/assert/mod.ts";
import { createStore } from "../src/core/store.ts";
import { computed, resetRegistry } from "../src/core/signals.ts";

Deno.test("Store Reactivity", () => {
    resetRegistry();
    const user = createStore("user", { name: "Jules", age: 30 });

    let label = "";
    const c = computed("label", () => `${user.name} is ${user.age}`);

    c.subscribe({
        update: () => {
            label = c.get();
        }
    });

    assertEquals(c.get(), "Jules is 30");

    user.age = 31;
    assertEquals(c.get(), "Jules is 31");
    assertEquals(label, "Jules is 31");

    user.name = "Max";
    assertEquals(c.get(), "Max is 31");
});
