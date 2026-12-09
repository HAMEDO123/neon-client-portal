import { requireEmployee } from "@/lib/employee-session";
import { BriefDetail } from "@/components/brief/brief-pages";

export const metadata = { title: "Style brief" };

export default async function EmployeeBriefPage({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee();
  const { id } = await params;
  return <BriefDetail id={id} base="/employee" canDelete={false} />;
}
