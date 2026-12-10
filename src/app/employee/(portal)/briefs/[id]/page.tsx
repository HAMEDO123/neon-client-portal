import { requireEmployee } from "@/lib/employee-session";
import { BriefDetail } from "@/components/brief/brief-pages";

export const metadata = { title: "Style brief" };

export default async function EmployeeBriefPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }> }) {
  await requireEmployee();
  const { id } = await params;
  const view = (await searchParams).view === "references" ? "references" : "questions";
  return <BriefDetail id={id} base="/employee" canDelete={false} view={view} />;
}
