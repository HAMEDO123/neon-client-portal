// A list of leads somebody on the team checks by phone and answers one by one
// (asked for on 2026-12-17: "اعمل رابط ابعته لوائل… يعمل تك على الناس اللي حكى
// معهم او لا، عشان انت تكون عارف"). The NEON Ads engine on the Mac makes one
// (`ops/leadcheck/create`), the link goes to the person in the team's group,
// and the answers are read back with `ops/leadcheck`. Pure: no database here.

export const LEAD_CHECK_STATUSES = ["reached", "booked", "no_answer", "not_interested", "wrong"] as const;
export type LeadCheckStatus = (typeof LEAD_CHECK_STATUSES)[number];

export const STATUS_LABEL: Record<LeadCheckStatus, string> = {
  reached: "حكيت معه",
  booked: "حكيت معه وأخذ موعد",
  no_answer: "ما رد",
  not_interested: "مش مهتم",
  wrong: "رقم غلط / مش زبون",
};

export type LeadCheckLead = { id: string; name: string; phone: string; project: string };
export type LeadCheckAnswer = { status: LeadCheckStatus; note: string; at: string };
export type LeadCheck = {
  title: string;
  intro: string;
  createdAt: string;
  leads: LeadCheckLead[];
  answers: Record<string, LeadCheckAnswer>;
};

export const SETTING_PREFIX = "lead_check:";
export const MAX_LEADS = 200;
export const MAX_NOTE = 1000;

/** The setting's key for a token, or null when the token is not one this module makes. */
export function settingKey(token: string): string | null {
  return /^[A-Za-z0-9_-]{16,64}$/.test(token) ? SETTING_PREFIX + token : null;
}

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/** The leads as sent by the engine, checked: each needs a name; ids are made when missing. */
export function readLeads(raw: unknown): LeadCheckLead[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error("The list of leads is empty.");
  if (raw.length > MAX_LEADS) throw new Error(`At most ${MAX_LEADS} leads in one list.`);
  return raw.map((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const name = clip(o.name, 120);
    if (!name) throw new Error(`Lead ${i + 1} has no name.`);
    return { id: clip(o.id, 40) || String(i + 1), name, phone: clip(o.phone, 40), project: clip(o.project, 400) };
  });
}

/** An answer from the page, checked. Throws a sentence for the person filling it in. */
export function readAnswer(status: unknown, note: unknown, now: Date): LeadCheckAnswer {
  if (!LEAD_CHECK_STATUSES.includes(status as LeadCheckStatus)) throw new Error("اختار شو صار مع الزبون.");
  return { status: status as LeadCheckStatus, note: clip(note, MAX_NOTE), at: now.toISOString() };
}

/** A stored list, or null when the stored text is not one. */
export function parseLeadCheck(value: string | null | undefined): LeadCheck | null {
  if (!value) return null;
  try {
    const v = JSON.parse(value) as LeadCheck;
    if (!v || !Array.isArray(v.leads)) return null;
    return { title: v.title ?? "", intro: v.intro ?? "", createdAt: v.createdAt ?? "", leads: v.leads, answers: v.answers ?? {} };
  } catch {
    return null;
  }
}

/** A phone number as a tel: link: 07… stays local, anything else keeps its +. */
export function telHref(phone: string): string {
  const d = phone.replace(/[^\d+]/g, "");
  return d ? `tel:${d}` : "";
}

/** The same number as a wa.me link, in international form (Jordan when it starts with 0). */
export function waHref(phone: string): string {
  let d = phone.replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = "962" + d.slice(1);
  return `https://wa.me/${d}`;
}
