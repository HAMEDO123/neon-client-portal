// NEON points: the studio's loyalty rule, in one place.
//
// The owner's words (2026-12-18): every square metre is a point, and a client
// who collects 1,000 gets 50 m² free. Points are the areas of that client's
// projects with the studio, added up — one project rarely reaches a thousand
// metres, so the rule only means anything across all of a client's work.
//
// Pure, and tested, because the figure on a client's phone is a promise the
// studio is held to.

export const LOYALTY = {
  /** points earned for each square metre */
  pointsPerMetre: 1,
  /** points that earn a reward */
  goal: 1000,
  /** square metres given free for each time the goal is reached */
  rewardMetres: 50,
} as const;

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/**
 * The whole square metres in an area as the studio typed it: "400 m²",
 * "17.84m", "٣٥٠ متر", "1,200 sqm". The first number in the text is the area;
 * anything that is not plainly a size is no metres at all, never a guess.
 */
export function metresOf(area: string | null | undefined): number {
  if (!area) return 0;
  const latin = [...area]
    .map((char) => {
      const arabic = ARABIC_DIGITS.indexOf(char);
      if (arabic >= 0) return String(arabic);
      const persian = PERSIAN_DIGITS.indexOf(char);
      if (persian >= 0) return String(persian);
      return char === "٫" ? "." : char === "٬" ? "," : char;
    })
    .join("");
  const found = /\d[\d,]*(?:\.\d+)?/.exec(latin);
  if (!found) return 0;
  const metres = Number(found[0].replace(/,/g, ""));
  // A phone number or a year typed into the box is not an area.
  if (!Number.isFinite(metres) || metres <= 0 || metres > 100_000) return 0;
  return Math.floor(metres);
}

export type Loyalty = {
  /** every point the client has collected */
  points: number;
  goal: number;
  rewardMetres: number;
  /** how many times the goal has been reached */
  rewardsEarned: number;
  /** square metres earned free so far */
  freeMetres: number;
  /** points collected towards the next reward (0 to goal − 1) */
  towardsNext: number;
  /** points still needed for the next reward */
  toNext: number;
  /** the projects that were counted */
  projects: number;
};

/** A client's points, from the areas of their projects as typed. */
export function loyaltyFor(areas: (string | null | undefined)[]): Loyalty {
  const counted = areas.map(metresOf).filter((metres) => metres > 0);
  const points = counted.reduce((sum, metres) => sum + metres * LOYALTY.pointsPerMetre, 0);
  const rewardsEarned = Math.floor(points / LOYALTY.goal);
  const towardsNext = points % LOYALTY.goal;
  return {
    points,
    goal: LOYALTY.goal,
    rewardMetres: LOYALTY.rewardMetres,
    rewardsEarned,
    freeMetres: rewardsEarned * LOYALTY.rewardMetres,
    towardsNext,
    toNext: LOYALTY.goal - towardsNext,
    projects: counted.length,
  };
}
