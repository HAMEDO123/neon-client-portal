import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BODY_LIMIT,
  TITLE_LIMIT,
  approvalNotice,
  autoNoticesOn,
  documentNotice,
  drawingNotice,
  inLanguage,
  messageNotice,
  photosNotice,
  readDeviceToken,
  readLanguage,
  readStudioNotice,
  snippet,
  stageNotice,
  studioNotice,
} from "../src/lib/client-notices";

// Notifications to clients: what they say, what is refused, and what is said
// only once.

test("the automatic ones are on until somebody turns them off", () => {
  assert.equal(autoNoticesOn(null), true);
  assert.equal(autoNoticesOn(undefined), true);
  assert.equal(autoNoticesOn("true"), true);
  assert.equal(autoNoticesOn("false"), false);
});

test("what the studio types is sent as typed, or refused with a reason", () => {
  assert.deepEqual(readStudioNotice({ title: "  Eid   Mubarak ", body: " From all of us.\n\n\n\nNEON " }), {
    ok: true,
    title: "Eid Mubarak",
    body: "From all of us.\n\nNEON",
  });
  assert.equal(readStudioNotice({ title: "", body: "x" }).ok, false);
  assert.equal(readStudioNotice({ title: "x", body: "   " }).ok, false);
  assert.equal(readStudioNotice({ title: null, body: undefined }).ok, false);
});

test("a text too long for a phone is refused, never cut", () => {
  const long = readStudioNotice({ title: "t".repeat(TITLE_LIMIT + 1), body: "b" });
  assert.equal(long.ok, false);
  assert.match(long.ok ? "" : long.error, new RegExp(String(TITLE_LIMIT + 1)));
  assert.equal(readStudioNotice({ title: "t", body: "b".repeat(BODY_LIMIT + 1) }).ok, false);
  assert.equal(readStudioNotice({ title: "t".repeat(TITLE_LIMIT), body: "b".repeat(BODY_LIMIT) }).ok, true);
});

test("the studio's own has no Arabic copy, no section and is never deduplicated", () => {
  const notice = studioNotice("مرحبا", "أهلاً بكم");
  assert.equal(notice.kind, "STUDIO");
  assert.equal(notice.titleAr, null);
  assert.equal(notice.section, null);
  assert.equal(notice.dedupeKey, null);
  // So an Arabic phone gets exactly what was typed.
  assert.deepEqual(inLanguage(notice, "ar"), { title: "مرحبا", body: "أهلاً بكم" });
});

test("every automatic one is written in both languages", () => {
  const all = [
    approvalNotice("Living room — final render"),
    messageNotice("Noted, two options by Thursday."),
    photosNotice("p1", "2026-12-18"),
    drawingNotice("p1", "2026-12-18"),
    documentNotice("p1", "2026-12-18"),
    stageNotice("p1", "PRICING", "2026-12-18")!,
  ];
  for (const notice of all) {
    assert.ok(notice.title.length > 0 && notice.title.length <= TITLE_LIMIT, notice.kind);
    assert.ok(notice.body.length > 0 && notice.body.length <= BODY_LIMIT, notice.kind);
    assert.ok(notice.titleAr && /[؀-ۿ]/.test(notice.titleAr), notice.kind);
    assert.ok(notice.bodyAr, notice.kind);
    assert.notDeepEqual(inLanguage(notice, "ar").title, inLanguage(notice, "en").title);
  }
});

test("a tap lands where the thing is", () => {
  assert.equal(approvalNotice("x").section, "approvals");
  assert.equal(messageNotice("x").section, "messages");
  assert.equal(photosNotice("p", "d").section, "gallery");
  assert.equal(drawingNotice("p", "d").section, "drawings");
  assert.equal(documentNotice("p", "d").section, "documents");
  assert.equal(stageNotice("p", "DESIGN", "d")!.section, null);
});

test("uploads are said once a day per project; approvals and messages every time", () => {
  assert.equal(photosNotice("p1", "2026-12-18").dedupeKey, photosNotice("p1", "2026-12-18").dedupeKey);
  assert.notEqual(photosNotice("p1", "2026-12-18").dedupeKey, photosNotice("p1", "2026-12-19").dedupeKey);
  assert.notEqual(photosNotice("p1", "2026-12-18").dedupeKey, photosNotice("p2", "2026-12-18").dedupeKey);
  assert.notEqual(photosNotice("p1", "2026-12-18").dedupeKey, drawingNotice("p1", "2026-12-18").dedupeKey);
  assert.notEqual(drawingNotice("p1", "2026-12-18").dedupeKey, documentNotice("p1", "2026-12-18").dedupeKey);
  assert.equal(approvalNotice("x").dedupeKey, null);
  assert.equal(messageNotice("x").dedupeKey, null);
});

test("a stage is named in both languages, once a day, and an unknown one says nothing", () => {
  const notice = stageNotice("p1", "TECHNICAL_DRAWINGS", "2026-12-18")!;
  assert.match(notice.body, /Technical Drawings/);
  assert.match(notice.bodyAr!, /المخططات التنفيذية/);
  assert.equal(notice.dedupeKey, stageNotice("p1", "TECHNICAL_DRAWINGS", "2026-12-18")!.dedupeKey);
  assert.notEqual(notice.dedupeKey, stageNotice("p1", "BOQ", "2026-12-18")!.dedupeKey);
  assert.equal(stageNotice("p1", "SOMETHING_ELSE", "2026-12-18"), null);
});

test("the stage names are the app's own", () => {
  const app = readFileSync(new URL("../ios/Client/Sources/Core/L10n.swift", import.meta.url), "utf8");
  for (const stage of ["CONCEPT", "DESIGN", "VISUALIZATION", "TECHNICAL_DRAWINGS", "PRICING", "APPROVAL", "HANDOVER"]) {
    const notice = stageNotice("p", stage, "d")!;
    const en = notice.body.replace(/^Now at: /, "").replace(/\.$/, "");
    const ar = notice.bodyAr!.replace(/^المرحلة الحالية: /, "").replace(/\.$/, "");
    assert.ok(app.includes(`"${en}": "${ar}"`), `${stage}: ${en} / ${ar}`);
  }
});

test("a long message is cut on a word, with an ellipsis", () => {
  const text = "word ".repeat(100);
  const cut = snippet(text, 50);
  assert.ok(cut.length <= 50);
  assert.ok(cut.endsWith("…"));
  assert.ok(!cut.includes("wor…"));
  assert.equal(snippet("  short   text ", 50), "short text");
  assert.ok(messageNotice("x".repeat(1000)).body.length <= BODY_LIMIT);
});

test("Arabic only where a notification has it, and only for an Arabic phone", () => {
  const notice = approvalNotice("Kitchen");
  assert.equal(inLanguage(notice, "en").title, notice.title);
  assert.equal(inLanguage(notice, "ar").title, notice.titleAr);
  assert.equal(inLanguage(notice, "fr").title, notice.title);
  assert.equal(readLanguage("ar"), "ar");
  assert.equal(readLanguage("AR"), "en");
  assert.equal(readLanguage(undefined), "en");
});

test("a device token is hex of a token's length, and nothing else is stored", () => {
  const token = "a1".repeat(32);
  assert.equal(readDeviceToken(token), token);
  assert.equal(readDeviceToken(` ${token.toUpperCase()} `), token);
  assert.equal(readDeviceToken("abc"), null);
  assert.equal(readDeviceToken("z".repeat(64)), null);
  assert.equal(readDeviceToken(42), null);
  assert.equal(readDeviceToken(null), null);
});

// ---------- Who may do what ----------

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("sending to clients is the manager's, and both actions say so in words", () => {
  const actions = read("src/lib/actions/client-notice-actions.ts");
  assert.equal((actions.match(/await requireAdmin\(\)/g) ?? []).length, 2);
  assert.ok(!actions.includes("await requireStaff()"));
});

test("the store is not a server-action module: sending must never be a public endpoint", () => {
  assert.ok(!/^"use server"/m.test(read("src/lib/client-notice-store.ts")));
});

test("the app's endpoints are scoped by the project's token", () => {
  for (const route of ["src/app/api/client/device/route.ts", "src/app/api/client/notifications/route.ts"]) {
    const source = read(route);
    const handlers = (source.match(/export async function (GET|POST|DELETE)/g) ?? []).length;
    assert.ok(handlers > 0);
    assert.equal((source.match(/await clientProject\(request\)/g) ?? []).length, handlers, route);
  }
});

test("a project that is not published is told nothing, and a pricing file is not announced while pricing is hidden", () => {
  const store = read("src/lib/client-notice-store.ts");
  assert.match(store, /publishState !== "PUBLISHED"\) return null/);
  assert.match(store, /clientMaySee\(\{ category \}, project\)\) return/);
});
