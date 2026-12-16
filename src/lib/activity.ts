import { prisma } from "@/lib/db";

export type ActivityType =
  | "viewed_project"
  | "viewed_render"
  | "viewed_drawing"
  | "downloaded_drawing"
  | "downloaded_document"
  | "downloaded_image"
  | "downloaded_package"
  | "downloaded_gallery_pdf"
  | "downloaded_project_pdf"
  | "viewed_boq"
  | "viewed_pricing"
  | "approved"
  | "requested_changes"
  | "commented"
  | "sent_to_client"
  | "sent_update"
  // A secured link (lib/secure-share.ts) caught the client trying to print,
  // save or capture the page. The detail says which.
  | "secure_attempt";

export async function logActivity(projectId: string, type: ActivityType, detail?: string) {
  await prisma.projectActivity.create({ data: { projectId, type, detail } }).catch(() => {});
}
