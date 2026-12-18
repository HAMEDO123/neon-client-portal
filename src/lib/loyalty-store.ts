import { prisma } from "@/lib/db";
import { phoneKey } from "@/lib/desk-projects";
import { loyaltyFor, type Loyalty } from "@/lib/loyalty";

// A client's points (lib/loyalty.ts), read for their app.
//
// A client is recognised by their phone number — the last nine digits, as the
// WhatsApp desk recognises them — because that is the one thing the studio
// writes the same way on each of a person's projects. A project with no phone
// on it counts by itself.
//
// Drafts do not count: a draft is a project the studio has not shown the
// client, and often one that has not been agreed. Only areas are read here,
// and only their sum leaves: nothing of another project reaches this one.

export async function clientLoyalty(project: {
  id: string;
  area: string | null;
  clientPhone: string | null;
}): Promise<Loyalty> {
  const key = phoneKey(project.clientPhone);
  if (!key) return loyaltyFor([project.area]);

  const others = await prisma.project.findMany({
    where: { id: { not: project.id }, publishState: { not: "DRAFT" }, clientPhone: { not: null } },
    select: { area: true, clientPhone: true },
  });
  const theirs = others.filter((other) => phoneKey(other.clientPhone) === key);
  return loyaltyFor([project.area, ...theirs.map((other) => other.area)]);
}
