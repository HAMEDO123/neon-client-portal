import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { QUESTIONS, SPACE_TYPES, optionImage } from "../src/lib/brief-bank";
import { cleanAnswers, directionOf, greetingName, guessSpaceType, isAnswered, keepPhotos, photosOf, photoSrc, progressOf, questionsFor } from "../src/lib/brief";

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
      wood: ["oak", "walnut", "dark"],
      seating: ["booths"],
      floor: ["lava"],
      notes: "  hello  ",
      __proto__: ["x"],
    });
    assert.deepEqual(clean.style, ["modern", "japandi", "boho"]);
    assert.deepEqual(clean.wood, ["oak", "walnut"]);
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

describe("picking a project fills the brief in", () => {
  it("reads the kind of place from the project", () => {
    assert.equal(guessSpaceType({ name: "Abu Hashem Villa", projectType: "Interior Design", portfolioCategory: "residential" }), "villa");
    assert.equal(guessSpaceType({ name: "Smile Care", projectType: "Dental clinic", portfolioCategory: "commercial" }), "clinic");
    assert.equal(guessSpaceType({ name: "Watin Cafe", projectType: "Interior design", portfolioCategory: "hospitality" }), "cafe");
    assert.equal(guessSpaceType({ name: "شقة عبدون", projectType: null, portfolioCategory: null }), "apartment");
    assert.equal(guessSpaceType({ name: "Zain HQ", projectType: "Interior Design", portfolioCategory: "offices" }), "office");
    assert.equal(guessSpaceType({ name: "Jabal Amman", projectType: "Interior Design", portfolioCategory: "residential" }), "apartment");
    assert.equal(guessSpaceType({ name: "حبيبة الاشرافية", projectType: "Interior Design", portfolioCategory: "hospitality" }), "restaurant");
  });

  it("says nothing when nothing says, so the kind already chosen stays", () => {
    assert.equal(guessSpaceType({ name: "Mr Ahmad", projectType: "Interior Design", portfolioCategory: "commercial" }), null);
    assert.equal(guessSpaceType({ name: "Hostel", projectType: "Interior design — boutique hostel", portfolioCategory: null }), null);
  });
});

describe("the client's own pictures", () => {
  it("are never taken from the browser, only kept from what is stored", () => {
    const fromBrowser = cleanAnswers("apartment", { photos: ["https://evil.example/x.jpg"], notes: "hi" });
    assert.equal(fromBrowser.photos, undefined);
    const kept = keepPhotos(fromBrowser, { photos: ["https://r2.example/briefs/a.jpg"] });
    assert.deepEqual(photosOf(kept), ["https://r2.example/briefs/a.jpg"]);
    assert.deepEqual(keepPhotos({ notes: "hi" }, {}), { notes: "hi" });
  });

  it("answer the Pinterest question on their own, and are shown through the platform", () => {
    const inspiration = questionsFor("villa").find((q) => q.id === "inspiration")!;
    assert.ok(inspiration.photos);
    assert.equal(isAnswered(inspiration, {}), false);
    assert.equal(isAnswered(inspiration, { photos: ["https://r2.example/briefs/a.jpg"] }), true);
    assert.equal(photoSrc("https://r2.example/briefs/a b.jpg", 320), "/api/media?u=https%3A%2F%2Fr2.example%2Fbriefs%2Fa%20b.jpg&w=320");
    assert.equal(photoSrc("/uploads/briefs/a.jpg"), "/uploads/briefs/a.jpg");
  });
});

describe("who the brief says hello to", () => {
  it("keeps a kunya whole and drops titles", () => {
    assert.equal(greetingName("Abu Hashem"), "Abu Hashem");
    assert.equal(greetingName("abu hashem villa"), "abu hashem");
    assert.equal(greetingName("أبو محمد النابلسي"), "أبو محمد");
    assert.equal(greetingName("أم علي"), "أم علي");
    assert.equal(greetingName("Mr Ahmad Saleh"), "Ahmad");
    assert.equal(greetingName("Dr. Khalil"), "Khalil");
    assert.equal(greetingName("المهندسة هيا"), "هيا");
    assert.equal(greetingName("Hala and Farrah"), "Hala");
    assert.equal(greetingName("  Test  "), "Test");
    assert.equal(greetingName("Abu"), "Abu");
  });
});

describe("the guest room's 'same as what I have'", () => {
  it("is offered on every choice of a guest-room brief, and stands alone", () => {
    const answers = cleanAnswers("guestroom", { style: ["modern", "keep"], guests: ["keep"], bed: ["low"] });
    assert.deepEqual(answers.style, ["keep"]);
    assert.equal(answers.guests, undefined);
    assert.deepEqual(answers.bed, ["low"]);
  });
  it("is not offered anywhere else", () => {
    assert.equal(cleanAnswers("apartment", { style: ["keep"] }).style, undefined);
  });
});
