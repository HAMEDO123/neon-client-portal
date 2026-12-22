import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { neverReturnedByItself, returnReason, returnsByItself } from "../src/lib/submission-review";

// A monthly-plan job's proof is sent back by itself when the check finds it
// short (2026-12-17). What must hold: only a gap or a proof that does not show
// it sends back, never a taste call; the person is told what is missing; and
// only plan jobs are touched.

describe("a plan job sent back by itself", () => {
  it("sends back on a gap or on a proof that does not show it, never on a taste call", () => {
    assert.equal(returnsByItself("changes-requested"), true);
    assert.equal(returnsByItself("clarification-required"), true);
    assert.equal(returnsByItself("human-review"), false);
    assert.equal(returnsByItself("accepted"), false);
  });

  it("says in detail what was asked, what was seen, what is missing and what to do", () => {
    const reason = returnReason([
      { required: "A SketchUp screenshot of the whole model", evidence: "a PDF page", verdict: "not-met", gap: "No SketchUp window." },
      { required: "At least 4 renders", evidence: null, verdict: "cannot-tell", gap: "Send the renders." },
      { required: "Looks good", evidence: null, verdict: "met", gap: null },
    ]);
    assert.match(reason, /1\) المطلوب: A SketchUp screenshot of the whole model/);
    assert.match(reason, /اللي شفناه باللي بعتته: a PDF page/);
    assert.match(reason, /الناقص: No SketchUp window\./);
    assert.match(reason, /2\) المطلوب: At least 4 renders/);
    assert.match(reason, /الناقص: Send the renders\./);
    assert.match(reason, /شو تعمل:/);
    assert.match(reason, /كيف تكمّلها: ارفع اللي ناقص على نفس المهمة/);
    assert.doesNotMatch(reason, /المطلوب: Looks good/);
    assert.ok(reason.length <= 2000);
  });

  it("is limited to plan jobs still waiting, and is switched off (2026-12-22)", () => {
    const review = readFileSync(join(__dirname, "../src/lib/submission-review.ts"), "utf8");
    assert.match(review, /first\.status !== "PENDING" \|\| !first\.assignedTask\?\.planTaskId/);
    // The owner: "شيل الارجاع التلقائي" — every proof waits for the manager.
    const verify = readFileSync(join(__dirname, "../src/lib/ai/verify-submission.ts"), "utf8");
    assert.ok(!verify.includes("returnIfShort("));
    const cron = readFileSync(join(__dirname, "../src/app/api/cron/notifications/route.ts"), "utf8");
    assert.match(cron, /if \(forced === "returns"\) \{/);
    assert.match(cron, /if \(forced === "plan"\) \{/);
  });

  // Proof sent in parts (2026-12-17): a photo, then a picture of the report.
  it("judges a proof sent in parts as one", () => {
    const verify = readFileSync(join(__dirname, "../src/lib/ai/verify-submission.ts"), "utf8");
    assert.match(verify, /id: \{ not: submission\.id \}/);
    assert.match(verify, /assignedTaskId: submission\.assignedTaskId/);
    assert.match(verify, /\.\.\.earlierPictures\.map/);
    assert.match(verify, /Judge everything sent together, as one proof/);
  });

  it("waits before sending back, and never sends back a proof that has a newer part", () => {
    const review = readFileSync(join(__dirname, "../src/lib/submission-review.ts"), "utf8");
    assert.match(review, /RETURN_GRACE_MS = 5 \* 60 \* 1000/);
    assert.match(review, /setTimeout\(resolve, graceMs\)/);
    assert.match(review, /if \(newer > 0\) return false;/);
  });
});

it("a send-back a restart interrupted is finished by the scheduler, once", () => {
  const review = readFileSync("src/lib/submission-review.ts", "utf8");
  assert.match(review, /export async function sweepShortProofs/);
  assert.match(review, /where: \{ id: submissionId, status: "PENDING" \},\s*data: \{ status: "REJECTED" \}/);
  assert.match(readFileSync("src/app/api/cron/notifications/route.ts", "utf8"), /ran\.returns = await sweepShortProofs/);
});

// The owner, 2026-12-20: «تاسكات الصيانه سيبك منها».
it("never sends a maintenance job back by itself", () => {
  assert.equal(neverReturnedByItself("صيانة الشركة: فلاتر المكيفات ونظافتها"), true);
  assert.equal(neverReturnedByItself("متابعة العيادة: تأسيس كهرباء الأسقف"), false);
  assert.equal(neverReturnedByItself(null), false);
});
