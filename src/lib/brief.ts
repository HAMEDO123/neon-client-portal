import { KEEP_OPTION, QUESTIONS, SECTIONS, isSpaceType, optionImage, optionsFor, type BriefQuestion, type SpaceType } from "@/lib/brief-bank";

// The rules of the client style brief, pure so they can be tested: which
// questions a client sees, what an answer may hold, and the short reading of
// the answers the studio gets at the top of the results.

/** question id -> chosen option ids, or the words for a text question. */
export type BriefAnswers = Record<string, string[] | string>;

export const BRIEF_PATH = "/brief";

/**
 * Which kind of place a project is, read from its name, type and portfolio
 * category, so picking the project fills the brief in (asked for 2026-12-09).
 * The most particular word wins: a "Dental clinic" is a clinic before it is
 * "commercial", and a villa is a villa before it is "residential". Null when
 * nothing says, and the kind already chosen is kept.
 */
const SPACE_WORDS: [SpaceType, RegExp][] = [
  ["clinic", /clinic|dental|dentist|medical|عياد|طبي|اسنان|أسنان/i],
  ["cafe", /caf[eé]|coffee|كافي|قهوة|كوفي/i],
  ["restaurant", /restaurant|diner|bistro|مطعم/i],
  ["villa", /villa|فيلا|فيلّا|قصر|chalet|شاليه/i],
  ["office", /office|workspace|مكتب|مكاتب/i],
  ["shop", /shop|store|showroom|boutique(?! hostel)|retail|محل|معرض/i],
  ["apartment", /apartment|flat|penthouse|duplex|شقة|شقه|residential|سكني/i],
];

export function guessSpaceType(project: { name?: string | null; projectType?: string | null; portfolioCategory?: string | null }): SpaceType | null {
  const words = [project.name, project.projectType].filter(Boolean).join(" ");
  for (const [type, pattern] of SPACE_WORDS) if (pattern.test(words)) return type;
  const category = (project.portfolioCategory ?? "").toLowerCase();
  if (category === "offices") return "office";
  if (category === "residential") return "apartment";
  // A café says so in its name (above); the studio's other hospitality work is restaurants.
  if (category === "hospitality") return "restaurant";
  return null;
}
const MAX_TEXT = 2000;

/** Titles dropped from a greeting: "Mr Ahmad" is greeted as Ahmad. */
const TITLES = /^(mr|mrs|ms|miss|dr|eng|prof|sheikh|السيد|السيدة|الأستاذ|الاستاذ|الأستاذة|المهندس|المهندسة|الدكتور|الدكتورة|الشيخ|د|م)\.?$/i;
/** The first half of a kunya, never a name by itself: "Abu Hashem", "أم علي". */
const KUNYA = /^(abu|abo|abou|um|umm|om|bin|ibn|أبو|ابو|أم|ام|بن|ابن)$/i;

/**
 * Who the brief says hello to (2026-12-09: "Abu Hashem" was greeted as
 * "أهلا Abu"). The first name, without a title in front of it, and with the
 * name after it when it starts a kunya.
 */
export function greetingName(clientName: string): string {
  const words = clientName.trim().split(/\s+/).filter(Boolean);
  while (words.length > 1 && TITLES.test(words[0])) words.shift();
  if (!words.length) return clientName.trim();
  if (words.length > 1 && KUNYA.test(words[0])) return `${words[0]} ${words[1]}`;
  return words[0];
}

/**
 * Pictures the client adds themselves, on a question marked `photos` (the
 * Pinterest one, asked for 2026-12-09). Kept in the answers under this key,
 * which no question uses. Only the upload action writes it: the browser's copy
 * of the answers is never trusted with it, so saving the answers keeps what is
 * stored (`keepPhotos`).
 */
export const PHOTOS_KEY = "photos";
export const MAX_PHOTOS = 10;

export function photosOf(answers: unknown): string[] {
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return [];
  const value = (answers as Record<string, unknown>)[PHOTOS_KEY];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** Cleaned answers from the browser, with the stored pictures put back. */
export function keepPhotos(clean: BriefAnswers, stored: unknown): BriefAnswers {
  const photos = photosOf(stored);
  return photos.length ? { ...clean, [PHOTOS_KEY]: photos } : clean;
}

/**
 * Where a stored picture is shown from: the platform's own /api/media rather
 * than R2's r2.dev address, which some networks here cannot open.
 */
export function photoSrc(url: string, width = 640) {
  return url.startsWith("/") ? url : `/api/media?u=${encodeURIComponent(url)}&w=${width}`;
}

/** The questions for a kind of place, in order, with the ones whose condition the answers do not meet left out. */
export function questionsFor(type: SpaceType, answers: BriefAnswers = {}): BriefQuestion[] {
  return QUESTIONS.filter((q) => q.for.includes(type)).filter((q) => {
    if (!q.showIf) return true;
    const held = answers[q.showIf.question];
    return Array.isArray(held) && held.some((id) => q.showIf!.any.includes(id));
  });
}

/**
 * What a browser sent, made into answers the bank allows: unknown questions and
 * options dropped, the most a question takes respected, words trimmed. The
 * browser is not trusted to have done any of it.
 */
export function cleanAnswers(type: SpaceType, raw: unknown): BriefAnswers {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const out: BriefAnswers = {};
  for (const q of QUESTIONS) {
    if (!q.for.includes(type) || !(q.id in input)) continue;
    const value = input[q.id];
    if (q.kind === "text") {
      if (typeof value === "string" && value.trim()) out[q.id] = value.trim().slice(0, MAX_TEXT);
      continue;
    }
    if (!Array.isArray(value)) continue;
    const allowed = new Set(optionsFor(q, type).map((o) => o.id));
    let picked = [...new Set(value.filter((v): v is string => typeof v === "string" && allowed.has(v)))];
    // "Same as what I have" stands alone.
    if (picked.includes(KEEP_OPTION.id)) picked = [KEEP_OPTION.id];
    const most = q.max ?? 1;
    if (picked.length) out[q.id] = picked.slice(0, most);
  }
  return out;
}

export function isAnswered(q: BriefQuestion, answers: BriefAnswers) {
  if (q.photos && photosOf(answers).length > 0) return true;
  const value = answers[q.id];
  return Array.isArray(value) ? value.length > 0 : typeof value === "string" && value.trim().length > 0;
}

/** How many of the questions this client sees have an answer. */
export function progressOf(type: SpaceType, answers: BriefAnswers) {
  const asked = questionsFor(type, answers);
  const done = asked.filter((q) => isAnswered(q, answers)).length;
  return { done, total: asked.length };
}

export type ChosenOption = { id: string; en: string; ar: string; image: string | null; swatch?: string[] };
export type AnsweredQuestion = {
  question: BriefQuestion;
  chosen: ChosenOption[];
  text: string | null;
  /** The client's own pictures, on a question that takes them. */
  photos: string[];
};

/** Every question the client was shown, with what they chose — for the studio's results page. */
export function readAnswers(type: SpaceType, answers: BriefAnswers): { section: (typeof SECTIONS)[number]; items: AnsweredQuestion[] }[] {
  const asked = questionsFor(type, answers);
  return SECTIONS.map((section) => ({
    section,
    items: asked
      .filter((q) => q.section === section.id)
      .map((question) => {
        const value = answers[question.id];
        const ids = Array.isArray(value) ? value : [];
        return {
          question,
          chosen: optionsFor(question, type)
            .filter((o) => ids.includes(o.id))
            .map((o) => ({ id: o.id, en: o.en, ar: o.ar, image: optionImage(question, o), swatch: o.swatch })),
          text: typeof value === "string" ? value : null,
          photos: question.photos ? photosOf(answers) : [],
        };
      }),
  })).filter((group) => group.items.length > 0);
}

/**
 * The studio's one-glance reading: the styles, the four "this or that" leans,
 * the palette and the main materials, in plain words. Only what was answered —
 * nothing is filled in for a question left blank.
 */
export function directionOf(type: SpaceType, answers: BriefAnswers) {
  const pick = (id: string) => {
    const q = QUESTIONS.find((x) => x.id === id);
    const value = answers[id];
    if (!q || !Array.isArray(value)) return [] as string[];
    return optionsFor(q, type).filter((o) => value.includes(o.id)).map((o) => o.en);
  };
  const styleQuestion = type === "apartment" || type === "villa" || type === "guestroom" ? "style" : type === "restaurant" || type === "cafe" ? "foodstyle" : "workstyle";
  const lines: { label: string; value: string }[] = [];
  const add = (label: string, values: string[]) => {
    if (values.length) lines.push({ label, value: values.join(", ") });
  };
  add("Style", pick(styleQuestion));
  add("Leans", [...pick("warmcool"), ...pick("lightdark"), ...pick("calmrich"), ...pick("lines")]);
  add("Colours", pick("palette"));
  add("Wood", pick("wood"));
  add("Floor", pick("floor"));
  add("Walls", pick("walls"));
  add("Metal", pick("metal"));
  add("Lighting", [...pick("mood"), ...pick("fixtures")]);
  add("Level", pick("budget"));
  add("Timing", pick("timeline"));
  return lines;
}

export function spaceTypeOf(value: string): SpaceType {
  return isSpaceType(value) ? value : "apartment";
}
