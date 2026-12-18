import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { LOYALTY, loyaltyFor, metresOf } from "../src/lib/loyalty";

// NEON points are a promise on a client's phone: a metre is a point, and a
// thousand points are fifty metres free. The areas are typed by hand, so the
// reading of them is what these tests hold still.

describe("metresOf", () => {
  it("reads an area the way the studio types it", () => {
    assert.equal(metresOf("400 m²"), 400);
    assert.equal(metresOf("350 m2"), 350);
    assert.equal(metresOf("1,200 sqm"), 1200);
    assert.equal(metresOf("٣٥٠ متر"), 350);
    assert.equal(metresOf("مساحة 220 م٢"), 220);
  });

  it("counts whole metres only", () => {
    assert.equal(metresOf("17.84m"), 17);
    assert.equal(metresOf("99.99 m²"), 99);
  });

  it("gives nothing for what is not plainly a size", () => {
    assert.equal(metresOf(null), 0);
    assert.equal(metresOf(""), 0);
    assert.equal(metresOf("two floors"), 0);
    assert.equal(metresOf("0 m²"), 0);
    assert.equal(metresOf("0791234567"), 0);
  });
});

describe("loyaltyFor", () => {
  it("is a point a metre, across every project", () => {
    const loyalty = loyaltyFor(["400 m²", "350 m²", null, "no size"]);
    assert.equal(loyalty.points, 750);
    assert.equal(loyalty.projects, 2);
    assert.equal(loyalty.rewardsEarned, 0);
    assert.equal(loyalty.freeMetres, 0);
    assert.equal(loyalty.towardsNext, 750);
    assert.equal(loyalty.toNext, 250);
  });

  it("gives fifty metres at a thousand points, and again at each thousand", () => {
    assert.equal(loyaltyFor(["999 m²"]).rewardsEarned, 0);

    const once = loyaltyFor(["600 m²", "400 m²"]);
    assert.equal(once.rewardsEarned, 1);
    assert.equal(once.freeMetres, 50);
    assert.equal(once.towardsNext, 0);
    assert.equal(once.toNext, 1000);

    const twice = loyaltyFor(["1,500 m²", "720 m²"]);
    assert.equal(twice.points, 2220);
    assert.equal(twice.rewardsEarned, 2);
    assert.equal(twice.freeMetres, 100);
    assert.equal(twice.toNext, 780);
  });

  it("starts from nothing", () => {
    const none = loyaltyFor([]);
    assert.equal(none.points, 0);
    assert.equal(none.toNext, LOYALTY.goal);
    assert.equal(none.goal, 1000);
    assert.equal(none.rewardMetres, 50);
  });
});
