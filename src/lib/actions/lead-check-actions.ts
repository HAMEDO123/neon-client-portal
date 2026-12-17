"use server";

import { answerLead } from "@/lib/lead-check-store";
import type { LeadCheckAnswer } from "@/lib/lead-check";

// The page's one write. No session: the link is the key (lib/lead-check-store.ts),
// the same as a client answering an approval on their project's page. Answers
// with a sentence rather than throwing one — a thrown message never reaches the
// page in production.
export async function saveLeadCheckAnswer(
  token: string,
  leadId: string,
  status: string,
  note: string
): Promise<{ ok: true; answer: LeadCheckAnswer } | { ok: false; error: string }> {
  try {
    const list = await answerLead(String(token), String(leadId), status, note);
    return { ok: true, answer: list.answers[String(leadId)] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "ما انحفظ، جرّب كمان مرة." };
  }
}
