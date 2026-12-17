import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CALL_FIELDS,
  CALL_HOURS,
  callHourRefusal,
  readsAsNoAnswer,
  answerNote,
  callDay,
  callFieldsOf,
  callTaskNote,
  callTaskTitle,
  callTitleStart,
  deskSlotOf,
  phoneOf,
  readCallAnswer,
  readDeskCard,
  telHref,
} from "../src/lib/client-calls";
import type { WorkHours } from "../src/lib/work-hours";

// A client the WhatsApp desk says to phone becomes a job, handed in with a
// screenshot and "did you book a visit?" (2026-11-29). What an answer must
// contain is the whole of the rule, so it is pinned here.

const TZ = "Asia/Amman";
const NOW = Date.parse("2026-11-29T09:00:00Z"); // 12:00 in Amman
const raw = (over: Partial<Record<"outcome" | "reason" | "visitAt" | "place", string>>) => ({
  outcome: "",
  reason: "",
  visitAt: "",
  place: "",
  ...over,
});

describe("the answer to a client call", () => {
  it("cannot be skipped", () => {
    const read = readCallAnswer(raw({}), TZ, NOW);
    assert.equal(read.ok, false);
  });

  it("needs a reason when no visit was booked", () => {
    assert.equal(readCallAnswer(raw({ outcome: "NOT_BOOKED" }), TZ, NOW).ok, false);
    const read = readCallAnswer(raw({ outcome: "NOT_BOOKED", reason: "  بدو يفكر  " }), TZ, NOW);
    assert.deepEqual(read, { ok: true, answer: { outcome: "NOT_BOOKED", reason: "بدو يفكر" } });
  });

  it("needs the day, the time and the place when one was booked", () => {
    assert.equal(readCallAnswer(raw({ outcome: "BOOKED", place: "عبدون" }), TZ, NOW).ok, false);
    assert.equal(readCallAnswer(raw({ outcome: "BOOKED", visitAt: "2026-11-30T16:00" }), TZ, NOW).ok, false);
    const read = readCallAnswer(raw({ outcome: "BOOKED", visitAt: "2026-11-30T16:00", place: "عبدون" }), TZ, NOW);
    assert.equal(read.ok, true);
    if (read.ok && read.answer.outcome === "BOOKED") {
      // The website's box is a wall clock in the studio: 16:00 in Amman is 13:00 UTC.
      assert.equal(read.answer.visitAt.toISOString(), "2026-11-30T13:00:00.000Z");
      assert.equal(read.answer.place, "عبدون");
    }
  });

  it("takes the phone's instant as it is", () => {
    const read = readCallAnswer(raw({ outcome: "BOOKED", visitAt: "2026-11-30T13:00:00Z", place: "x" }), TZ, NOW);
    assert.ok(read.ok && read.answer.outcome === "BOOKED" && read.answer.visitAt.toISOString() === "2026-11-30T13:00:00.000Z");
  });

  it("refuses a time already gone, or one a year out", () => {
    assert.equal(readCallAnswer(raw({ outcome: "BOOKED", visitAt: "2026-11-28T16:00", place: "x" }), TZ, NOW).ok, false);
    assert.equal(readCallAnswer(raw({ outcome: "BOOKED", visitAt: "2027-11-30T16:00", place: "x" }), TZ, NOW).ok, false);
  });

  it("rides in the proof's note, answer first", () => {
    const booked = answerNote({ outcome: "BOOKED", visitAt: new Date("2026-11-30T13:00:00Z"), place: "عبدون" }, TZ, "زبون لطيف");
    assert.match(booked, /^✅ رتّب موعد زيارة: /);
    assert.match(booked, /4:00/);
    assert.match(booked, /المكان: عبدون\n\nزبون لطيف$/);
    assert.equal(answerNote({ outcome: "NOT_BOOKED", reason: "سافر" }, TZ, null), "❌ ما رتّب موعد\nالسبب: سافر");
  });
});

describe("the desk's card", () => {
  it("needs a number to ring", () => {
    assert.equal(readDeskCard({ chatId: "x@lid", phone: "" }).ok, false);
    assert.equal(readDeskCard({ chatId: "", phone: "+962790000000" }).ok, false);
    const read = readDeskCard({ chatId: "962790000000@s.whatsapp.net", phone: "+962 79 000 0000", name: "أبو أحمد", talk: ["مرحبا", ""] });
    assert.ok(read.ok);
    if (read.ok) {
      assert.equal(read.card.phone, "+962790000000");
      assert.deepEqual(read.card.talk, ["مرحبا"]);
    }
  });

  it("says phone only, in the job itself", () => {
    const card = { chatId: "c", name: "أبو أحمد", phone: "+962790000000", asked: "تصميم شقة", intent: null, talk: ["عرّف بحالك"], when: "now", appointment: null };
    assert.equal(callTaskTitle(card), "اتصل على أبو أحمد هاتفياً");
    const note = callTaskNote(card);
    assert.match(note, /هاتفياً فقط — ممنوع التواصل معه على الواتساب/);
    assert.match(note, /الرقم: \+962790000000/);
    assert.match(note, /• عرّف بحالك/);
  });

  it("asks to confirm an appointment the auto-reply booked, by phone, never as a site visit of its own", () => {
    const read = readDeskCard({ chatId: "c", phone: "+962790000000", name: "سارة", appointment: "الأحد 30 نوفمبر الساعة 4" });
    assert.ok(read.ok);
    if (!read.ok) return;
    assert.equal(callTaskTitle(read.card), "أكّد الموعد مع سارة هاتفياً");
    const note = callTaskNote(read.card);
    assert.match(note, /هاتفياً فقط/);
    assert.match(note, /الموعد اللي رتّبه الرد التلقائي: الأحد 30 نوفمبر الساعة 4/);
  });

  it("tells the two calls apart by how the title starts, so a handed-in one is not handed out again", () => {
    const call = { name: "سارة", phone: "+962790000000", appointment: null };
    const confirm = { ...call, appointment: "الأحد الساعة 4" };
    assert.ok(callTaskTitle(call).startsWith(callTitleStart(call)));
    assert.ok(callTaskTitle(confirm).startsWith(callTitleStart(confirm)));
    assert.ok(!callTaskTitle(confirm).startsWith(callTitleStart(call)));
    assert.ok(!callTaskTitle(call).startsWith(callTitleStart(confirm)));
  });

  it("reads numbers the way a phone dials them", () => {
    assert.equal(phoneOf("00962 79-000-0000"), "+962790000000");
    assert.equal(phoneOf("0790000000"), "0790000000");
    assert.equal(phoneOf("12"), null);
    assert.equal(telHref("+962 79 000 0000"), "tel:+962790000000");
  });
});

describe("the day a call is due", () => {
  const hours = { start: "11:00", end: "19:00", days: [0, 1, 2, 3, 4, 6] } as unknown as WorkHours;
  it("is today, tomorrow's next working day when the desk said so", () => {
    // 2026-11-29 is a Sunday.
    assert.equal(callDay("now", "2026-11-29", hours), "2026-11-29");
    assert.equal(callDay("tomorrow", "2026-11-29", hours), "2026-11-30");
    // Friday is not worked.
    assert.equal(callDay("today", "2026-12-04", hours), "2026-12-05");
  });
});

describe("the desk's appointment book", () => {
  it("gets the visit on Jordan's wall clock", () => {
    assert.equal(deskSlotOf(new Date("2026-11-30T13:00:00Z"), TZ), "2026-11-30T16:00");
  });
});

describe("the phone sends what the server reads", () => {
  it("uses the same field names", () => {
    const form = new FormData();
    form.set(CALL_FIELDS.outcome, "BOOKED");
    form.set(CALL_FIELDS.visitAt, "2026-11-30T13:00:00Z");
    form.set(CALL_FIELDS.place, " عبدون ");
    assert.deepEqual(callFieldsOf(form), { outcome: "BOOKED", reason: "", visitAt: "2026-11-30T13:00:00Z", place: "عبدون" });

    const swift = readFileSync("ios/Sources/Features/Me/ProofSheet.swift", "utf8");
    for (const name of Object.values(CALL_FIELDS)) assert.ok(swift.includes(`"${name}"`), `ProofSheet.swift sends ${name}`);
  });

  it("is answered through submitProof on every path", () => {
    const route = readFileSync("src/app/api/mobile/tasks/[id]/proof/route.ts", "utf8");
    const action = readFileSync("src/lib/actions/my-assigned-actions.ts", "utf8");
    assert.match(route, /callFieldsOf\(formData\)/);
    assert.match(action, /callFieldsOf\(formData\)/);
  });
});

// 2026-12-17: no call at night, and "no answer" moves the job rather than handing it in.
it("a call is handed in only between 08:00 and 19:00", () => {
  assert.equal(callHourRefusal(CALL_HOURS.from), null);
  assert.equal(callHourRefusal(18), null);
  assert.ok(callHourRefusal(19));
  assert.ok(callHourRefusal(22));
  assert.ok(callHourRefusal(0));
  assert.ok(callHourRefusal(7));
});

it("no answer is its own outcome, and needs no reason", () => {
  const read = readCallAnswer({ outcome: "no_answer", reason: "", visitAt: "", place: "" }, TZ, NOW);
  assert.deepEqual(read, { ok: true, answer: { outcome: "NO_ANSWER", reason: "ما رد" } });
});

it("an older phone's 'not booked, he did not answer' reads as no answer", () => {
  for (const reason of ["ما برد", "ما بترد على الهاتف", "ما رد", "من صبح برن ما برد", "تلفونو ما برن بعتلو واتس", "مش عم يرد", "no answer"]) {
    assert.ok(readsAsNoAnswer(reason), reason);
    const read = readCallAnswer({ outcome: "NOT_BOOKED", reason, visitAt: "", place: "" }, TZ, NOW);
    assert.equal(read.ok && read.answer.outcome, "NO_ANSWER", reason);
  }
  for (const reason of ["ما بدها تصميم", "بدوش يشتغل مجرد سؤال", "الرقم سعودي", "فصلت علي وما رجعت رنت", "مافي عندها اشي بدها تصممو"]) {
    assert.equal(readsAsNoAnswer(reason), false, reason);
  }
});

it("the note says nobody answered", () => {
  assert.match(answerNote({ outcome: "NO_ANSWER", reason: "ما برد" }, TZ, null), /^📵 ما رد/);
});
