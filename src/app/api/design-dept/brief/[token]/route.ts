import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { designDeptAuthorised } from "@/lib/design-dept";
import { directionOf, readAnswers, spaceTypeOf, type BriefAnswers } from "@/lib/brief";

// A client's style brief, as the design department reads it before it starts:
// the one-glance direction and every answer in words (Arabic and English),
// with the address of each picture they picked.

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  if (!designDeptAuthorised(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const { token } = await context.params;
  const brief = await prisma.styleBrief.findUnique({ where: { token } });
  if (!brief) return NextResponse.json({ error: "No such brief." }, { status: 404 });

  const type = spaceTypeOf(brief.spaceType);
  const answers = (brief.answers ?? {}) as BriefAnswers;
  const origin = new URL(request.url).origin;
  const direction = directionOf(type, answers);

  return NextResponse.json({
    clientName: brief.clientName,
    clientPhone: brief.clientPhone,
    spaceType: type,
    submitted: !!brief.submittedAt,
    projectId: brief.projectId,
    direction,
    direction_text: direction.map((line) => `${line.label}: ${line.value}`).join(" · "),
    sections: readAnswers(type, answers).map((group) => ({
      section: { en: group.section.en, ar: group.section.ar },
      items: group.items
        .filter((item) => item.chosen.length > 0 || item.text || item.photos.length > 0)
        .map((item) => ({
          question: { en: item.question.en, ar: item.question.ar },
          chosen: item.chosen.map((o) => ({ en: o.en, ar: o.ar, image: o.image ? origin + o.image : null, swatch: o.swatch ?? null })),
          text: item.text,
          photos: item.photos,
        })),
    })),
  });
}
