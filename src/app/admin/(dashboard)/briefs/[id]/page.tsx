import { BriefDetail } from "@/components/brief/brief-pages";

// One client's style brief: the link to send, the reading of it at a glance,
// a board of every picture they picked, and every answer under its section.

export const metadata = { title: "Style brief" };

export default async function BriefPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BriefDetail id={id} base="/admin" canDelete />;
}
