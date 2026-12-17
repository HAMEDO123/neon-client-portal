import { requireEmployee } from "@/lib/employee-session";
import { portfolioUrl } from "@/lib/portfolio-store";
import { PortfolioOrder } from "@/components/admin/portfolio-order";

// The portfolio's order, for the team too (2026-12-17, Salem: «كنت اقدر ارتب
// البورتوفوليو يعني اي بروجت يبين اول»). The same list and arrows as the
// manager's page; the studio's WhatsApp number on it stays the manager's.

export const metadata = { title: "Portfolio" };

export default async function EmployeePortfolioPage() {
  await requireEmployee();
  const url = portfolioUrl();

  return (
    <div className="wide-page flex flex-col gap-6">
      <div>
        <h1 className="text-ink">Portfolio</h1>
        <p className="mt-1 text-sm text-ink/50">
          The order projects show in on the public portfolio. Use the arrows to move one up or down.{" "}
          <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-ink underline">
            Open the portfolio
          </a>
        </p>
      </div>
      <PortfolioOrder portal="/employee" />
    </div>
  );
}
