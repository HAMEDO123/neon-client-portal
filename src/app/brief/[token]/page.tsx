import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { prisma } from "@/lib/db";
import { spaceTypeOf, type BriefAnswers } from "@/lib/brief";
import { BriefFlow } from "@/components/brief/brief-flow";

// The client's style brief (lib/brief.ts). No sign-in: the link is the key,
// as with a project's page. Kept out of search engines.

export const metadata: Metadata = {
  title: "NEON — Your style",
  robots: { index: false, follow: false },
  openGraph: { title: "NEON — استبيان الذوق", description: "اختار الصور اللي بتشبهك عشان نصمملك مكانك." },
};

export default async function BriefPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const brief = await prisma.styleBrief.findUnique({ where: { token } });

  if (!brief) {
    return (
      <main className="client-page flex min-h-screen items-center justify-center bg-background px-6">
        <div className="glass-strong flex max-w-sm flex-col items-center rounded-3xl px-10 py-14 text-center">
          <Lock size={20} className="text-ink/30" />
          <h1 className="mt-4 text-lg font-semibold text-ink">الرابط مش شغال</h1>
          <p className="mt-2 text-sm text-ink/55">Please check the link NEON sent you.</p>
        </div>
      </main>
    );
  }

  return (
    <BriefFlow
      token={brief.token}
      clientName={brief.clientName}
      spaceType={spaceTypeOf(brief.spaceType)}
      initialAnswers={(brief.answers ?? {}) as BriefAnswers}
      initialStep={brief.step}
      submitted={Boolean(brief.submittedAt)}
    />
  );
}
