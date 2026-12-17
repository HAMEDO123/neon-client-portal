import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseLeadCheck, readAnswer, readLeads, settingKey, telHref, waHref } from "../src/lib/lead-check";

describe("lead-check lists", () => {
  it("accepts only tokens it could have made", () => {
    assert.equal(settingKey("abcDEF0123456789_-xy"), "lead_check:abcDEF0123456789_-xy");
    assert.equal(settingKey("short"), null);
    assert.equal(settingKey("../../etc/passwd-aaaaaaaa"), null);
  });

  it("needs a name for every lead and numbers the ones without an id", () => {
    const leads = readLeads([{ name: " Dima ", phone: "0796", project: "شقة" }, { id: "x", name: "Rita" }]);
    assert.deepEqual(leads.map((l) => [l.id, l.name]), [["1", "Dima"], ["x", "Rita"]]);
    assert.throws(() => readLeads([]));
    assert.throws(() => readLeads([{ phone: "07" }]));
  });

  it("refuses an answer without a known status, and clips the note", () => {
    assert.throws(() => readAnswer("maybe", "", new Date()));
    const a = readAnswer("booked", "x".repeat(2000), new Date("2026-12-17T10:00:00Z"));
    assert.equal(a.status, "booked");
    assert.equal(a.note.length, 1000);
    assert.equal(a.at, "2026-12-17T10:00:00.000Z");
  });

  it("reads back what it stored, and nothing else", () => {
    assert.equal(parseLeadCheck("not json"), null);
    assert.equal(parseLeadCheck(JSON.stringify({ title: "t" })), null);
    assert.deepEqual(parseLeadCheck(JSON.stringify({ title: "t", leads: [] }))?.answers, {});
  });

  it("dials a Jordanian 07 number locally and messages it internationally", () => {
    assert.equal(telHref("0796 123 456"), "tel:0796123456");
    assert.equal(waHref("0796123456"), "https://wa.me/962796123456");
    assert.equal(waHref("+966 55 296"), "https://wa.me/96655296");
  });
});
