import { BriefList } from "@/components/brief/brief-pages";

// The client style briefs (lib/brief.ts): make one, send its link, read what
// the client picked. The team has the same screen at /employee/briefs.

export const metadata = { title: "Style briefs" };

export default function BriefsPage() {
  return <BriefList base="/admin" />;
}
