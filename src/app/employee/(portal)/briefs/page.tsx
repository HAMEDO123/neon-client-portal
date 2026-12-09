import { requireEmployee } from "@/lib/employee-session";
import { BriefList } from "@/components/brief/brief-pages";

// The client style briefs for the whole team (decided 2026-12-09): the same
// screen as the manager's /admin/briefs — make one, send its link, read the
// answers. Deleting one stays the manager's.

export const metadata = { title: "Style briefs" };

export default async function EmployeeBriefsPage() {
  await requireEmployee();
  return <BriefList base="/employee" />;
}
