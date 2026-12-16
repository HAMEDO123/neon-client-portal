import { NextResponse } from "next/server";
import { portfolioContact, portfolioProjects } from "@/lib/portfolio-store";
import { categoryLabel, whatsappLink } from "@/lib/portfolio";

// NEON's public work, for the client's app: what `/work` shows, as JSON.
//
// The one client route that asks for no code, because there is nothing of a
// client's in it — it is the studio's own portfolio, already public at `/work`,
// read through the same store (`lib/portfolio-store.ts`) that names every field
// it selects. Somebody who installs the app before NEON has given them a code
// sees the studio's work and how to reach it, rather than a locked door.
//
// A project's drawings are left out: the app shows the photos, and `/work` is
// where a drawing's PDF opens.

export const dynamic = "force-dynamic";

export async function GET() {
  const [projects, contact] = await Promise.all([portfolioProjects(), portfolioContact()]);

  return NextResponse.json({
    projects: projects.map((project) => ({
      id: project.id,
      title: project.title,
      category: project.category,
      // The English label; the app has the Arabic for each, as the website does.
      categoryLabel: categoryLabel(project.category),
      place: project.place,
      area: project.area,
      note: project.note,
      cover: project.cover,
      photos: project.photos,
    })),
    // A wa.me link to the studio, or null while no number is set.
    whatsapp: whatsappLink(contact),
  });
}
