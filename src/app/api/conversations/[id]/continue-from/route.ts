import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Re-tail the conversation chain to a specific successful turn, so the next
 * chained generation continues from that result instead of the latest one.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : null;
  if (!jobId) {
    return NextResponse.json({ error: "jobId is required" }, { status: 400 });
  }

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || job.conversationId !== id) {
    return NextResponse.json({ error: "Turn not found in this conversation" }, { status: 404 });
  }
  if (job.status !== "succeeded" || !job.interactionId) {
    return NextResponse.json(
      { error: "Only successful turns can be continued from" },
      { status: 400 }
    );
  }

  // A pending/running job would overwrite the pointer when it succeeds.
  const active = await prisma.job.count({
    where: { conversationId: id, status: { in: ["pending", "running"] } },
  });
  if (active > 0) {
    return NextResponse.json(
      { error: "Wait for the running generation to finish before switching the chain" },
      { status: 409 }
    );
  }

  const conversation = await prisma.conversation.update({
    where: { id },
    // "active" re-enables chaining if the conversation had gone stale.
    data: { lastInteractionId: job.interactionId, status: "active" },
  });
  return NextResponse.json({
    id: conversation.id,
    lastInteractionId: conversation.lastInteractionId,
    status: conversation.status,
  });
}
