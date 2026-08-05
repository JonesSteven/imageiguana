import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { serializeJob } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const job = await prisma.job.findUnique({
    where: { id },
    include: { images: { orderBy: { outputIndex: "asc" } } },
  });
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
  return NextResponse.json(serializeJob(job));
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (body?.status !== "canceled") {
    return NextResponse.json({ error: "Only { status: \"canceled\" } is supported" }, { status: 400 });
  }
  // Only still-pending jobs can be canceled; a running API call can't be recalled.
  const updated = await prisma.job.updateMany({
    where: { id, status: "pending" },
    data: { status: "canceled", finishedAt: new Date() },
  });
  if (updated.count === 0) {
    const job = await prisma.job.findUnique({ where: { id }, select: { status: true } });
    if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    return NextResponse.json(
      { error: `Job is ${job.status} and can no longer be canceled` },
      { status: 409 }
    );
  }
  return NextResponse.json({ ok: true });
}
