import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { designDeptAuthorised } from "@/lib/design-dept";
import { saveFile } from "@/lib/storage";
import { refreshProject } from "@/lib/project-paths";

// One finished file from the design department, onto the project's page:
// a render into the gallery (room "Renders" unless one is named), a drawing
// under Drawings, anything else under Documents. One file a request.

export const dynamic = "force-dynamic";

const DRAWING_CATEGORY: [RegExp, string][] = [
  [/elec|كهرب|light|إنار/i, "Electrical"],
  [/plumb|water|مياه|صرف|صحي/i, "Plumbing"],
  [/hvac|تكييف|ac\b/i, "HVAC"],
  [/ceil|سقف|أسقف|جبس/i, "Ceiling"],
  [/floor|أرضي|تبليط/i, "Flooring"],
  [/furn|أثاث|عفش/i, "Furniture"],
];

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!designDeptAuthorised(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const { id } = await context.params;
  const project = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!project) return NextResponse.json({ error: "No such project." }, { status: 404 });

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "No file." }, { status: 400 });
  const kind = String(form.get("kind") ?? "document");
  const name = String(form.get("name") ?? file.name);
  const title = name.replace(/\.[A-Za-z0-9]+$/, "");

  try {
    if (kind === "render") {
      const spaceName = String(form.get("space") ?? "") || "Renders";
      const space =
        (await prisma.gallerySpace.findFirst({ where: { projectId: id, name: spaceName } })) ??
        (await prisma.gallerySpace.create({
          data: { projectId: id, name: spaceName, order: await prisma.gallerySpace.count({ where: { projectId: id } }) },
        }));
      const saved = await saveFile(file, `projects/${id}/gallery`, "image");
      const image = await prisma.galleryImage.create({
        data: { spaceId: space.id, imageUrl: saved.url, order: await prisma.galleryImage.count({ where: { spaceId: space.id } }) },
      });
      const current = await prisma.project.findUnique({ where: { id }, select: { coverImageUrl: true } });
      if (!current?.coverImageUrl) await prisma.project.update({ where: { id }, data: { coverImageUrl: saved.url } });
      refreshProject(id);
      return NextResponse.json({ ok: true, id: image.id });
    }

    if (kind === "drawing") {
      const saved = await saveFile(file, `projects/${id}/drawings`, "document");
      const category = DRAWING_CATEGORY.find(([pattern]) => pattern.test(name))?.[1] ?? "Architectural";
      const drawing = await prisma.drawing.create({
        data: {
          projectId: id,
          category,
          name: title,
          fileUrl: saved.url,
          fileType: saved.fileType,
          fileSize: saved.fileSize,
          order: await prisma.drawing.count({ where: { projectId: id } }),
        },
      });
      refreshProject(id);
      return NextResponse.json({ ok: true, id: drawing.id });
    }

    const saved = await saveFile(file, `projects/${id}/documents`, "document");
    const document = await prisma.document.create({
      data: {
        projectId: id,
        category: "Other",
        title,
        fileUrl: saved.url,
        fileType: saved.fileType,
        fileSize: saved.fileSize,
        order: await prisma.document.count({ where: { projectId: id } }),
      },
    });
    refreshProject(id);
    return NextResponse.json({ ok: true, id: document.id });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Upload failed." }, { status: 400 });
  }
}
