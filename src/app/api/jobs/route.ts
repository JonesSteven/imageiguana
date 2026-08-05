import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { serializeJob } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const active = url.searchParams.get("active");
  const conversationId = url.searchParams.get("conversationId");

  const jobs = await prisma.job.findMany({
    where: {
      ...(active ? { status: { in: ["pending", "running"] } } : {}),
      ...(conversationId ? { conversationId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { images: { orderBy: { outputIndex: "asc" } }, conversation: { select: { title: true } } },
  });

  return NextResponse.json(
    jobs.map((j) => ({ ...serializeJob(j), conversationTitle: j.conversation.title }))
  );
}
