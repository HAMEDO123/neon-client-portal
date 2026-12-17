import { readVisitWhen } from "@/lib/site-visits";
import { isWorkingDay, nextWorkingDay, type WorkHours } from "@/lib/work-hours";

// Phoning a client the WhatsApp desk says should be rung to book a visit
// (2026-11-29: "لما يرتب موعد بدي اياه ينزل تاسك على وائل يتواصل معه هاتفيا
// فقط ممنوع يتواصل معه واتس اب واثبات التاسك رح يكون عبارة صورة للمكالمة …
// متبوعة بسؤال رتبت موعد او لا").
//
// The desk posts its "📞 زبون لازم تحكوا معه" card to the team group and, from
// that day, also hands the call to one person as an ordinary job
// (lib/client-call-store.ts, /api/desk/client-call). The proof is a screenshot
// of the call and an answer that cannot be skipped:
//
//   - booked: the day, the time and the place, written by hand — which makes a
//     site visit at once and puts it in the desk's appointment book;
//   - not booked: why.
//
// Pure, and tested: what an answer must contain, and the words the job and the
// manager's review are given.

export const CALL_OUTCOMES = ["BOOKED", "NOT_BOOKED", "NO_ANSWER"] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

// The manager's rules for calling clients (2026-12-17, after reading a week of
// call proofs that were screenshots of a phone still ringing, one at ten at
// night: «ممنوع تحكي مع زبون بالليل، آخر مكالمة تعملها الساعة ٧ مساءً، وأي
// تسليم للمكالمات بعد مرفوض، وفي حال اتصلت على حدا وما رد بتترحّل التاسك معك
// لليوم اللي بعده»):
//
//   - a call is handed in between CALL_HOURS.from and CALL_HOURS.until, studio
//     time, and refused outside them — so a call is not made at night either;
//   - "no answer" is not a hand-in: the job moves to the next working day,
//     still the caller's, and is not sent for review (lib/task-proof.ts).

/** When a client may be rung and a call handed in: from 08:00, until 19:00. */
export const CALL_HOURS = { from: 8, until: 19 } as const;

/** The refusal for a call handed in at this hour of the studio's day, or null. */
export function callHourRefusal(hour: number): string | null {
  if (hour >= CALL_HOURS.from && hour < CALL_HOURS.until) return null;
  return "ممنوع الاتصال بالزباين بالليل: آخر مكالمة الساعة 7 المسا، وأي تسليم لمكالمة بعدها مرفوض. اتصل عليه بكرا الصبح.";
}

/**
 * Whether a "not booked" reason says nobody picked up. A phone build from
 * before NO_ANSWER can only send NOT_BOOKED with a reason, and «ما رد» there
 * is a no-answer all the same.
 */
export function readsAsNoAnswer(reason: string): boolean {
  return /(?:ما|مش|لا|لم)\s*(?:عم\s*)?(?:بي|بت|ب|ي|ت)?(?:رد|ترد|يرد)|(?:ما|مش)\s*(?:عم\s*)?(?:بي|ب)?رن|مسكر|مغلق|مطفي|no\s*answer|didn'?t\s*(?:answer|pick)|not\s*answer/i.test(
    reason
  );
}

/** The answer as a form or the phone sent it, before it is read. */
export type RawCallAnswer = { outcome: string; reason: string; visitAt: string; place: string };

export type CallAnswer =
  | { outcome: "BOOKED"; visitAt: Date; place: string }
  | { outcome: "NOT_BOOKED"; reason: string }
  /** Nobody picked up: the job moves to the next working day, not to review. */
  | { outcome: "NO_ANSWER"; reason: string };

/** The field names, shared by the website's form and the phone's multipart. */
export const CALL_FIELDS = { outcome: "callOutcome", reason: "callReason", visitAt: "visitAt", place: "visitPlace" } as const;

export function callFieldsOf(form: FormData): RawCallAnswer {
  const read = (name: string) => String(form.get(name) ?? "").trim();
  return {
    outcome: read(CALL_FIELDS.outcome),
    reason: read(CALL_FIELDS.reason),
    visitAt: read(CALL_FIELDS.visitAt),
    place: read(CALL_FIELDS.place),
  };
}

/** A visit booked further ahead than this is a typo in the year, not a plan. */
export const FURTHEST_VISIT_DAYS = 180;
/** A visit "booked" for a time already gone by more than this is a mistake. */
const PAST_GRACE_MS = 60 * 60 * 1000;

/**
 * Reads the answer, or says what is missing — in a sentence for the person on
 * the phone, since this is the one thing standing between their call and the
 * manager.
 */
export function readCallAnswer(
  raw: RawCallAnswer,
  timeZone: string,
  now: number = Date.now()
): { ok: true; answer: CallAnswer } | { ok: false; error: string } {
  const outcome = raw.outcome.toUpperCase();
  if (!CALL_OUTCOMES.includes(outcome as CallOutcome)) {
    return { ok: false, error: "Say whether you booked a visit with the client." };
  }

  if (outcome === "NO_ANSWER") {
    return { ok: true, answer: { outcome: "NO_ANSWER", reason: raw.reason.trim().slice(0, 1000) || "ما رد" } };
  }

  if (outcome === "NOT_BOOKED") {
    const reason = raw.reason.trim().slice(0, 1000);
    if (!reason) return { ok: false, error: "Write why no visit was booked." };
    if (readsAsNoAnswer(reason)) return { ok: true, answer: { outcome: "NO_ANSWER", reason } };
    return { ok: true, answer: { outcome: "NOT_BOOKED", reason } };
  }

  if (!raw.visitAt.trim()) return { ok: false, error: "Pick the day and time of the visit." };
  const when = readVisitWhen(raw.visitAt, timeZone);
  if (!when.ok || !when.at) return { ok: false, error: "That day and time could not be read." };
  if (when.at.getTime() < now - PAST_GRACE_MS) return { ok: false, error: "That day and time has already passed." };
  if (when.at.getTime() > now + FURTHEST_VISIT_DAYS * 24 * 60 * 60 * 1000) {
    return { ok: false, error: "That is more than six months away. Check the date." };
  }
  const place = raw.place.trim().slice(0, 300);
  if (!place) return { ok: false, error: "Write where the visit is." };
  return { ok: true, answer: { outcome: "BOOKED", visitAt: when.at, place } };
}

/** "الأحد، 30 نوفمبر، 4:00 م" — in the studio's zone, Western digits. */
export function visitWhenLabel(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("ar-u-nu-latn", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(at);
}

/**
 * The proof's note: the answer first, then whatever they wrote. The answer
 * rides in the note so the manager's review queue, the month's export and the
 * phone's "What you sent" all show it without learning a new field.
 */
export function answerNote(answer: CallAnswer, timeZone: string, note: string | null): string {
  const head =
    answer.outcome === "BOOKED"
      ? `✅ رتّب موعد زيارة: ${visitWhenLabel(answer.visitAt, timeZone)}\nالمكان: ${answer.place}`
      : answer.outcome === "NO_ANSWER"
        ? `📵 ما رد\n${answer.reason}`
        : `❌ ما رتّب موعد\nالسبب: ${answer.reason}`;
  return note ? `${head}\n\n${note}` : head;
}

/**
 * The visit's time as the desk's appointment book writes it: Jordan's wall
 * clock, "YYYY-MM-DDTHH:MM".
 */
export function deskSlotOf(at: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** What the desk sends about a client to phone. */
export type DeskCallCard = {
  chatId: string;
  name: string | null;
  phone: string;
  asked: string | null;
  intent: string | null;
  talk: string[];
  /** The desk's own "when to call": now, today or tomorrow. */
  when: string | null;
  /**
   * An appointment the desk's auto-reply booked by itself, as it wrote it:
   * then the call is to confirm it (2026-11-29: "لا تنزل سايت فيزت لحالك، هي
   * نفسها تاسك الاتصال او التأكيد على الموعد"). Null for a client to ring.
   */
  appointment: string | null;
};

/** Reads the desk's card, or says what is wrong with it. */
export function readDeskCard(body: Record<string, unknown>): { ok: true; card: DeskCallCard } | { ok: false; error: string } {
  const text = (value: unknown, most: number) => String(value ?? "").trim().slice(0, most) || null;
  const chatId = text(body.chatId, 200);
  if (!chatId) return { ok: false, error: "Send the chat's id." };
  const phone = phoneOf(String(body.phone ?? ""));
  if (!phone) return { ok: false, error: "There is no phone number to call." };
  const talk = Array.isArray(body.talk)
    ? body.talk.map((line) => String(line ?? "").trim().slice(0, 300)).filter(Boolean).slice(0, 6)
    : [];
  return {
    ok: true,
    card: {
      chatId,
      name: text(body.name, 120),
      phone,
      asked: text(body.asked, 600),
      intent: text(body.intent, 300),
      talk,
      when: text(body.when, 20),
      appointment: text(body.appointment, 300),
    },
  };
}

/** "+962 7…" with anything but digits and a leading + taken out; null when there are too few digits to ring. */
export function phoneOf(raw: string): string | null {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return trimmed.startsWith("+") || trimmed.startsWith("00") ? `+${digits.replace(/^00/, "")}` : digits;
}

/** A link that dials the number. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/** The day the call is due: today, unless the desk said tomorrow or today is not worked. */
export function callDay(when: string | null, todayKey: string, hours: WorkHours): string {
  if (when === "tomorrow" || !isWorkingDay(hours, todayKey)) return nextWorkingDay(hours, todayKey);
  return todayKey;
}

/** How the job's title starts, which says which of the two calls it is. */
export function callTitleStart(card: Pick<DeskCallCard, "appointment">): string {
  return card.appointment ? "أكّد الموعد مع " : "اتصل على ";
}

export function callTaskTitle(card: Pick<DeskCallCard, "name" | "phone" | "appointment">): string {
  return `${callTitleStart(card)}${card.name ?? card.phone} هاتفياً`.slice(0, 200);
}

/** The rule, said where it cannot be missed. */
export const PHONE_ONLY = "📞 هاتفياً فقط — ممنوع التواصل معه على الواتساب.";

export function callTaskNote(card: DeskCallCard): string {
  return [
    PHONE_ONLY,
    card.appointment ? `الموعد اللي رتّبه الرد التلقائي: ${card.appointment}
اتصل عليه وأكّد معه الموعد ومكان الزيارة.` : null,
    `الرقم: ${card.phone}`,
    card.asked ? `شو طلب: ${card.asked}` : null,
    card.intent ? `جدّيته: ${card.intent}` : null,
    card.talk.length ? `شو تحكيله:\n${card.talk.map((line) => `• ${line}`).join("\n")}` : null,
    "",
    "بعد المكالمة: ابعت صورة شاشة للمكالمة بعد ما يرد والمدة ظاهرة، وجاوب إذا رتّبت موعد أو لا.",
    "آخر مكالمة الساعة 7 المسا، وأي تسليم بعدها مرفوض. إذا ما رد اختار «ما رد» والتاسك بيترحّل لليوم اللي بعده.",
  ]
    .filter((line) => line !== null)
    .join("\n")
    .slice(0, 2000);
}

export const CALL_DELIVERABLE = "صورة شاشة للمكالمة، وجواب: رتّبت موعد زيارة أو لا.";
/** What the photo is checked against. Only what a screenshot can show. */
export const CALL_ACCEPTANCE = "صورة شاشة لمكالمة هاتفية مع الزبون (مش محادثة واتساب)";

export function visitTitleFor(name: string | null, phone: string): string {
  return `زيارة موقع — ${name ?? phone}`.slice(0, 200);
}
