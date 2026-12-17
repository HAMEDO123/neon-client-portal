import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import {
  parseLeadCheck,
  readAnswer,
  readLeads,
  settingKey,
  type LeadCheck,
} from "@/lib/lead-check";

// Kept in AppSetting as one JSON row per list (`lead_check:<token>`): a list is
// a handful of rows that lives for a few days, not a table's worth of data.
// The token is the key, as a project's link is: whoever has the link may answer.

export async function createLeadCheck(title: string, intro: string, rawLeads: unknown): Promise<{ token: string }> {
  const leads = readLeads(rawLeads);
  const token = crypto.randomBytes(18).toString("base64url");
  const value: LeadCheck = {
    title: title.trim().slice(0, 200) || "Leads to check",
    intro: intro.trim().slice(0, 2000),
    createdAt: new Date().toISOString(),
    leads,
    answers: {},
  };
  await prisma.appSetting.create({ data: { key: settingKey(token)!, value: JSON.stringify(value) } });
  return { token };
}

export async function readLeadCheck(token: string): Promise<LeadCheck | null> {
  const key = settingKey(token);
  if (!key) return null;
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return parseLeadCheck(row?.value);
}

/** Saves one lead's answer. Read and written in one transaction so two answers at once both stay. */
export async function answerLead(token: string, leadId: string, status: unknown, note: unknown): Promise<LeadCheck> {
  const key = settingKey(token);
  if (!key) throw new Error("الرابط مش صحيح.");
  const answer = readAnswer(status, note, new Date());
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "AppSetting" WHERE key = ${key} FOR UPDATE`;
    const row = await tx.appSetting.findUnique({ where: { key } });
    const list = parseLeadCheck(row?.value);
    if (!list) throw new Error("الرابط مش صحيح أو انتهى.");
    if (!list.leads.some((l) => l.id === leadId)) throw new Error("هالزبون مش بالقائمة.");
    list.answers[leadId] = answer;
    await tx.appSetting.update({ where: { key }, data: { value: JSON.stringify(list) } });
    return list;
  });
}
