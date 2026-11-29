import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { mobileEmployee } from "@/lib/mobile-auth";
import { callOfTask } from "@/lib/client-call-store";
import { telHref } from "@/lib/client-calls";

// Whether a job is a client call (lib/client-calls.ts), and who to ring — what
// the phone's proof sheet asks before it is drawn, so the question "did you
// book a visit?" appears on exactly the jobs that need it without every task
// list having to carry it.
//
// { clientCall: null } for any other job. Scoped to the person asking, so
// somebody else's job is not found.

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const employee = await mobileEmployee(request);
  if (!employee) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const { id } = await context.params;
  const job = await prisma.assignedTask.findFirst({ where: { id, employeeId: employee.id }, select: { id: true, state: true } });
  if (!job) return NextResponse.json({ clientCall: null });

  const call = await callOfTask(job.id);
  if (!call) return NextResponse.json({ clientCall: null });

  return NextResponse.json({
    clientCall: {
      name: call.clientName,
      phone: call.clientPhone,
      tel: telHref(call.clientPhone),
      outcome: call.outcome,
      reason: call.reason,
      visitAt: call.visitAt?.toISOString() ?? null,
      visitPlace: call.visitPlace,
      // More photos while the answer is with the manager need no second answer.
      answerNeeded: !(job.state === "SUBMITTED" && call.outcome),
    },
  });
}
