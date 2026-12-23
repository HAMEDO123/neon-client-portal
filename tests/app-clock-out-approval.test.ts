import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The owner, 2026-12-20: a clock-out from the app "sends an approval from the manager".
it("makes a clock-out from the app wait for the manager", () => {
  const store = readFileSync("src/lib/app-clock-store.ts", "utf8");
  assert.match(store, /if \(kind === "out"\) \{[\s\S]*?pending: true \};\s*\}/);
  const review = readFileSync("src/lib/actions/app-clock-review-actions.ts", "utf8");
  assert.match(review, /await requireAdmin\(\)/);
  assert.match(review, /where: \{ id: attemptId, outcome: attempt.outcome \}/);
  assert.match(readFileSync("src/lib/mobile/registry/me.ts", "utf8"), /if \(punch\.pending\) throw new Refusal/);
  assert.match(readFileSync("src/lib/actions/app-clock-actions.ts", "utf8"), /if \(punch\.pending\) return \{ ok: false/);
});
