import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { bootJson, cleanBoard, readBoard, lovedCount, boardImage } from "../src/lib/brief-board";
import { BOARD_DATA } from "../src/lib/brief-board-data";
import { BOARD_HTML } from "../src/lib/brief-board-page";

const first = BOARD_DATA.rooms[0].items[0];
const pal = BOARD_DATA.pals[0];

test("keeps only references, pieces, rooms and colours the board has", () => {
  const state = cleanBoard({
    likes: { [first.n]: true, 999: true, x: true },
    mat: { [first.n]: { [first.parts[0].id]: { c: pal.c[0], p: pal.id }, 77: { c: "#000000", p: pal.id }, [first.parts[1].id]: { c: "red", p: pal.id } } },
    notes: { [BOARD_DATA.rooms[0].key]: "keep the bed", nowhere: "x", [BOARD_DATA.rooms[1].key]: "   " },
    name: "A".repeat(500),
    lang: "fr",
  });
  assert.deepEqual(Object.keys(state.likes), [String(first.n)]);
  assert.deepEqual(Object.keys(state.mat[String(first.n)]), [String(first.parts[0].id)]);
  assert.deepEqual(Object.keys(state.notes), [BOARD_DATA.rooms[0].key]);
  assert.equal(state.name.length, 120);
  assert.equal(state.lang, "en");
});

test("anything that is not an object reads as an empty board", () => {
  for (const junk of [null, undefined, "x", 3, []]) {
    const state = cleanBoard(junk);
    assert.equal(lovedCount(state), 0);
    assert.deepEqual(readBoard(state), []);
  }
});

test("reads the loved looks back by room, with colour names from the palette", () => {
  const state = cleanBoard({
    likes: { [first.n]: true },
    mat: { [first.n]: { [first.parts[0].id]: { c: pal.c[0].toUpperCase(), p: pal.id } } },
    notes: { [BOARD_DATA.rooms[2].key]: "only a note here" },
  });
  const rooms = readBoard(state);
  assert.equal(rooms.length, 2);
  assert.equal(rooms[0].loved[0].n, first.n);
  assert.equal(rooms[0].loved[0].image, boardImage(first.n));
  assert.equal(rooms[0].loved[0].colours[0].name, pal.nm[0]);
  assert.equal(rooms[1].loved.length, 0);
  assert.equal(rooms[1].note, "only a note here");
});

test("every reference has its picture in public/brief/refs", () => {
  for (const room of BOARD_DATA.rooms) for (const item of room.items) assert.ok(existsSync(`public${boardImage(item.n)}`), boardImage(item.n));
});

test("the page carries no embedded pictures, one boot slot, and saves to the brief", () => {
  assert.ok(!BOARD_HTML.includes(";base64,"));
  assert.equal(BOARD_HTML.split("__NEON_BOOT__").length, 2);
  assert.match(BOARD_HTML, /neonSync\(\)/);
  for (const path of BOARD_HTML.match(/\/brief\/refs\/[\w.-]+/g) ?? []) assert.ok(existsSync(`public${path}`), path);
});

test("the boot data cannot close the script, and reads back the same", () => {
  const value = { note: "</script><script>alert(1)</script>" };
  const out = bootJson(value);
  assert.ok(!out.includes("<"));
  assert.deepEqual(JSON.parse(out), value);
});
