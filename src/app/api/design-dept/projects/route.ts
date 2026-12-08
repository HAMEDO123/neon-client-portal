import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { briefTokenOf, designDeptAuthorised } from "@/lib/design-dept";
import { generateProjectToken } from "@/lib/tokens";
import { generateAccessCode } from "@/lib/client-codes";

// The design department opens a project's page. Always a DRAFT: the client
// sees nothing until the manager has looked and pressed Publish.

export const dynamic = "force-dynamic";

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

export async function POST(request: Request) {
  if (!designDeptAuthorised(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send this as JSON." }, { status: 400 });
  }
  const name = text(body.name);
  if (!name) return NextResponse.json({ error: "A project needs a name." }, { status: 400 });

  const delivery = text(body.deliveryDate);
  const deliveryDate = delivery && !Number.isNaN(Date.parse(delivery)) ? new Date(delivery) : null;

  const project = await prisma.project.create({
    data: {
      name,
      token: generateProjectToken(name),
      accessCode: generateAccessCode(),
      clientName: text(body.clientName) ?? name,
      clientPhone: text(body.clientPhone),
      location: text(body.location),
      area: text(body.area),
      projectType: text(body.projectType),
      description: text(body.description),
      deliveryDate,
    },
  });

  // The brief the client filled in belongs to this project from now on.
  const briefToken = briefTokenOf(body.briefUrl);
  if (briefToken) {
    await prisma.styleBrief.updateMany({ where: { token: briefToken, projectId: null }, data: { projectId: project.id } });
  }

  return NextResponse.json({ id: project.id });
}
