import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readLeadCheck } from "@/lib/lead-check-store";
import { LeadCheckForm } from "@/components/lead-check/lead-check-form";

// A list of leads to check by phone (lib/lead-check.ts). No sign-in: the link is
// the key, and it is sent to one person in the team's group. Kept out of search
// engines, and never cached, so two people answering see each other's ticks.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "NEON · متابعة الزباين", robots: { index: false, follow: false } };

export default async function LeadCheckPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const list = await readLeadCheck(token);
  if (!list) notFound();
  return <LeadCheckForm token={token} list={list} />;
}
