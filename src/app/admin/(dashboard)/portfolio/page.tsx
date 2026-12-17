import { portfolioContact, portfolioUrl } from "@/lib/portfolio-store";
import { PortfolioLink } from "@/components/admin/portfolio-link";
import { PortfolioOrder } from "@/components/admin/portfolio-order";

// The public portfolio as the manager runs it (lib/portfolio.ts): the link,
// the projects on it in their order, and the projects with photos that are not.
// Which photos a project shows is chosen on that project's Portfolio tab.

export const metadata = { title: "Portfolio" };

export default async function PortfolioAdminPage() {
  const whatsapp = await portfolioContact();
  const url = portfolioUrl();

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Portfolio</h1>
        <p className="mt-1 text-sm text-ink/55">
          A public page of the work you choose, to send to people thinking of hiring NEON. A project goes on it by itself the first
          time it is published. Clients&apos; names, phones and prices never appear on it.
        </p>
      </div>

      <PortfolioLink url={url} whatsapp={whatsapp} />

      <PortfolioOrder portal="/admin" />
    </div>
  );
}
