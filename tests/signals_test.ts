
import { assertEquals } from "https://deno.land/std@0.210.0/assert/mod.ts";
import { signal, computed, resetRegistry, StateRegistry } from "../src/core/signals.ts";

Deno.test("Signal reactivity", () => {
  resetRegistry();
  const count = signal("s1", 0);
  let doubleValue = 0;

  // Mock subscriber
  const double = computed("c1", () => count.get() * 2);

  // Effect-like behavior
  const subscriber = {
      update: () => {
          doubleValue = double.get();
      }
  };
  double.subscribe(subscriber);

  // Initial state
  assertEquals(count.get(), 0);
  assertEquals(double.get(), 0);

  // Update signal
  count.set(5);
  assertEquals(count.get(), 5);
  // Computed should update
  assertEquals(double.get(), 10);
  // Subscriber should have been notified and updated local var
  assertEquals(doubleValue, 10);
});

Deno.test("Registry tracking", () => {
    resetRegistry();
    signal("s1", 10);
    signal("s2", 20);

    assertEquals(StateRegistry.has("s1"), true);
    assertEquals(StateRegistry.has("s2"), true);
    assertEquals(StateRegistry.size, 2);
});
