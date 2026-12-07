import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { QUESTIONS, SPACE_TYPES, optionImage } from "../src/lib/brief-bank";
import { cleanAnswers, directionOf, progressOf, questionsFor } from "../src/lib/brief";

describe("the style brief", () => {
  it("asks each kind of place its own questions", () => {
    const home = questionsFor("apartment").map((q) => q.id);
    const food = questionsFor("restaurant").map((q) => q.id);
    assert.ok(home.includes("sofa") && !home.includes("seating"));
    assert.ok(food.includes("seating") && !food.includes("sofa"));
    assert.ok(questionsFor("villa").some((q) => q.id === "majlis"));
    assert.ok(!home.includes("majlis"));
  });

  it("shows a follow-up question only when its condition is answered", () => {
    assert.ok(!questionsFor("apartment").some((q) => q.id === "kidsroom"));
    assert.ok(questionsFor("apartment", { who: ["kids"] }).some((q) => q.id === "kidsroom"));
  });

  it("keeps only what the bank allows, and no more than a question takes", () => {
    const clean = cleanAnswers("apartment", {
      style: ["modern", "japandi", "boho", "classic"],
      wood: ["oak", "walnut"],
      seating: ["booths"],
      floor: ["lava"],
      notes: "  hello  ",
      __proto__: ["x"],
    });
    assert.deepEqual(clean.style, ["modern", "japandi", "boho"]);
    assert.deepEqual(clean.wood, ["oak"]);
    assert.equal(clean.seating, undefined);
    assert.equal(clean.floor, undefined);
    assert.equal(clean.notes, "hello");
    assert.deepEqual(cleanAnswers("apartment", "nonsense"), {});
  });

  it("counts progress over the questions this client sees", () => {
    const { done, total } = progressOf("cafe", { foodstyle: ["industrial"], notes: "x" });
    assert.equal(done, 2);
    assert.equal(total, questionsFor("cafe").length);
  });

  it("reads a direction from what was answered and nothing else", () => {
    assert.deepEqual(directionOf("villa", {}), []);
    const lines = directionOf("villa", { style: ["japandi"], warmcool: ["warm"], lightdark: ["light"] });
    assert.deepEqual(lines, [
      { label: "Style", value: "Japandi" },
      { label: "Leans", value: "Warm, Light & airy" },
    ]);
  });

  it("has unique ids and every space type has questions", () => {
    const ids = QUESTIONS.map((q) => q.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const q of QUESTIONS) assert.equal(new Set(q.options.map((o) => o.id)).size, q.options.length, q.id);
    for (const type of SPACE_TYPES) assert.ok(questionsFor(type).length >= 10, type);
  });

  it("has a picture on disk for every picture option", () => {
    const missing = QUESTIONS.flatMap((q) => q.options.map((o) => optionImage(q, o)).filter((src): src is string => Boolean(src)))
      .filter((src) => !existsSync(join(process.cwd(), "public", src)));
    assert.deepEqual(missing, []);
  });
});
