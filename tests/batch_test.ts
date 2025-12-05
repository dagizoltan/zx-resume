
import { assertEquals } from "https://deno.land/std@0.210.0/assert/mod.ts";
import { signal, computed, batch, resetRegistry } from "../src/core/signals.ts";

Deno.test("Batch Updates", () => {
    resetRegistry();
    const s1 = signal("s1", 1);
    const s2 = signal("s2", 1);

    let updateCount = 0;
    const c1 = computed("c1", () => {
        return s1.get() + s2.get();
    });

    c1.subscribe({
        update: () => {
            updateCount++;
        }
    });

    assertEquals(c1.get(), 2);
    assertEquals(updateCount, 0);

    // Updates without batch
    s1.set(2);
    assertEquals(updateCount, 1);
    s2.set(2);
    assertEquals(updateCount, 2);
    assertEquals(c1.get(), 4);

    // Updates with batch
    batch(() => {
        s1.set(3);
        s2.set(3);
        // Should not have updated yet
        // Wait, c1 is computed. Computed might recompute eagerly if accessed?
        // But `notify` adds to pendingEffects.
        // `c1` recompute is triggered via `notify`.
    });

    // After batch, should have updated ONCE more.
    // s1.set(3) -> marks c1 dirty (pending)
    // s2.set(3) -> marks c1 dirty (pending)
    // flush -> c1.recompute() -> notifies subscribers -> updateCount++

    // However, pendingEffects is a Set. So c1 is in there once.
    // So c1 recomputes once.
    // And c1 notifies subscriber once?
    // c1.recompute() calls c1.notify().
    // c1.notify() is called INSIDE flushPendingEffects?
    // `sub.recompute()` is called. `recompute` calls `notify`.
    // `notify` sees `batchDepth === 0` (because flush happens after depth--).
    // So `notify` triggers subscriber update immediately.

    assertEquals(c1.get(), 6);
    assertEquals(updateCount, 3); // 2 + 1 = 3
});
