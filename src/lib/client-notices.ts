// Notifications to a client's app: what each one says, in both languages,
// where a tap lands, and what makes two of them the same one.
//
// Pure — no database and no Apple — so the wording, the limits and the
// "once a day" rules are what the tests pin. `client-notice-store.ts` writes
// and sends them.
//
// Two kinds of notification come through here:
//   - the ones the studio types on the admin's Client notifications screen
//     (STUDIO), sent as typed in whatever language that is;
//   - the ones the platform says by itself when something a client is waiting
//     for arrives — a design to approve, a message, photos, a drawing, a
//     document, the project moving a stage — written here in English and
//     Arabic, and sent in the language that phone's app is in.

export type NoticeKind = "STUDIO" | "MESSAGE" | "APPROVAL" | "PHOTOS" | "DRAWING" | "DOCUMENT" | "STAGE";

/** Where a tap lands in the app. The app reads these names (PushRouter.swift). */
export type NoticeSection = "approvals" | "messages" | "gallery" | "drawings" | "documents";

export type NoticeDraft = {
  kind: NoticeKind;
  title: string;
  body: string;
  titleAr: string | null;
  bodyAr: string | null;
  section: NoticeSection | null;
  dedupeKey: string | null;
};

/** AppSetting: "false" turns the automatic ones off. Unset means on. */
export const CLIENT_NOTICES_AUTO = "client_notices_auto";

export function autoNoticesOn(value: string | null | undefined): boolean {
  return value !== "false";
}

// A lock screen shows about four lines; what does not fit is cut by the phone
// mid-word. The studio's own text is held to these so it arrives whole.
export const TITLE_LIMIT = 60;
export const BODY_LIMIT = 240;

/** Text cut to fit, on a word where there is one, with an ellipsis. */
export function snippet(text: string, limit: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

// ---------- What the studio types ----------

export type StudioNotice =
  | { ok: true; title: string; body: string }
  | { ok: false; error: string };

/**
 * A notification as the manager typed it, or the sentence saying what is
 * wrong with it. Refused rather than cut: a message to every client that
 * ends mid-word is worse than being asked to shorten it.
 */
export function readStudioNotice(input: { title: unknown; body: unknown }): StudioNotice {
  const title = typeof input.title === "string" ? input.title.replace(/\s+/g, " ").trim() : "";
  const body = typeof input.body === "string" ? input.body.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : "";

  if (!title) return { ok: false, error: "Write a title." };
  if (!body) return { ok: false, error: "Write the message." };
  if (title.length > TITLE_LIMIT) {
    return { ok: false, error: `The title is ${title.length} characters. A phone shows about ${TITLE_LIMIT}.` };
  }
  if (body.length > BODY_LIMIT) {
    return { ok: false, error: `The message is ${body.length} characters. A phone shows about ${BODY_LIMIT}.` };
  }
  return { ok: true, title, body };
}

export function studioNotice(title: string, body: string): NoticeDraft {
  return { kind: "STUDIO", title, body, titleAr: null, bodyAr: null, section: null, dedupeKey: null };
}

// ---------- What the platform says by itself ----------

/** A design the client is asked to approve. Each one is its own notification. */
export function approvalNotice(itemLabel: string): NoticeDraft {
  const item = snippet(itemLabel, 120);
  return {
    kind: "APPROVAL",
    title: "A design is ready for your approval",
    body: item,
    titleAr: "تصميم جاهز لاعتمادك",
    bodyAr: item,
    section: "approvals",
    dedupeKey: null,
  };
}

/** The studio wrote to the client. */
export function messageNotice(message: string): NoticeDraft {
  const text = snippet(message, BODY_LIMIT);
  return {
    kind: "MESSAGE",
    title: "A message from NEON",
    body: text,
    titleAr: "رسالة من NEON",
    bodyAr: text,
    section: "messages",
    dedupeKey: null,
  };
}

/**
 * New photos. One a day per project however many are uploaded: a site visit's
 * eight photos go up one request each, and eight notifications for them is a
 * client switching notifications off.
 */
export function photosNotice(projectId: string, dayKey: string): NoticeDraft {
  return {
    kind: "PHOTOS",
    title: "New design photos",
    body: "NEON added new photos to your project.",
    titleAr: "صور تصميم جديدة",
    bodyAr: "أضافت NEON صورًا جديدة إلى مشروعك.",
    section: "gallery",
    dedupeKey: `photos:${projectId}:${dayKey}`,
  };
}

export function drawingNotice(projectId: string, dayKey: string): NoticeDraft {
  return {
    kind: "DRAWING",
    title: "New drawings",
    body: "NEON added drawings to your project.",
    titleAr: "مخططات جديدة",
    bodyAr: "أضافت NEON مخططات إلى مشروعك.",
    section: "drawings",
    dedupeKey: `drawing:${projectId}:${dayKey}`,
  };
}

export function documentNotice(projectId: string, dayKey: string): NoticeDraft {
  return {
    kind: "DOCUMENT",
    title: "A new document",
    body: "NEON added a document to your project.",
    titleAr: "مستند جديد",
    bodyAr: "أضافت NEON مستندًا إلى مشروعك.",
    section: "documents",
    dedupeKey: `document:${projectId}:${dayKey}`,
  };
}

// The app's own names for the stages (ios/Client/Sources/Core/L10n.swift).
const STAGES: Record<string, { en: string; ar: string }> = {
  CONCEPT: { en: "Concept", ar: "الفكرة" },
  DESIGN: { en: "Design Development", ar: "تطوير التصميم" },
  VISUALIZATION: { en: "3D Visualization", ar: "التصوّر ثلاثي الأبعاد" },
  TECHNICAL_DRAWINGS: { en: "Technical Drawings", ar: "المخططات التنفيذية" },
  BOQ: { en: "BOQ", ar: "جدول الكميات" },
  PRICING: { en: "Execution Pricing", ar: "تسعير التنفيذ" },
  APPROVAL: { en: "Final Approval", ar: "الموافقة النهائية" },
  HANDOVER: { en: "Handover", ar: "التسليم النهائي" },
};

/**
 * The project moved to another stage. Nothing for a stage this file does not
 * know, and the same stage on the same day is said once — a manager correcting
 * a mis-click must not send the client two.
 */
export function stageNotice(projectId: string, stage: string, dayKey: string): NoticeDraft | null {
  const name = STAGES[stage];
  if (!name) return null;
  return {
    kind: "STAGE",
    title: "Your project moved forward",
    body: `Now at: ${name.en}.`,
    titleAr: "مشروعك تقدّم خطوة",
    bodyAr: `المرحلة الحالية: ${name.ar}.`,
    section: null,
    dedupeKey: `stage:${projectId}:${stage}:${dayKey}`,
  };
}

// ---------- Reading one ----------

type Written = { title: string; body: string; titleAr: string | null; bodyAr: string | null };

/** A notification's words in a phone's language: Arabic where it has them. */
export function inLanguage(notice: Written, language: string): { title: string; body: string } {
  if (language === "ar" && notice.titleAr && notice.bodyAr) {
    return { title: notice.titleAr, body: notice.bodyAr };
  }
  return { title: notice.title, body: notice.body };
}

/** The language an app said it is in. Anything but Arabic is English. */
export function readLanguage(value: unknown): "en" | "ar" {
  return value === "ar" ? "ar" : "en";
}

/**
 * An Apple device token as the app sends it: hex, and long enough to be one.
 * Anything else is refused rather than stored and sent to for ever.
 */
export function readDeviceToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim().toLowerCase();
  return /^[0-9a-f]{64,200}$/.test(token) ? token : null;
}
