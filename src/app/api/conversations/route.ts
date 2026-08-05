import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DEFAULT_MODEL, DEFAULT_PARAMS } from "@/lib/models";
import { createConversationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * The sidebar list is bounded: each row costs a thumbnail sub-query and a
 * filtered job count, so an unbounded scan gets expensive as conversations
 * accumulate. The client raises `limit` to page in more.
 */
export const DEFAULT_LIMIT = 60;
const MAX_LIMIT = 500;

function parseLimit(raw: string | null): number {
  const n = Number(raw ?? DEFAULT_LIMIT);
  if (!Number.isFinite(n)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(n)));
}

export async function GET(req: NextRequest) {
  const limit = parseLimit(req.nextUrl.searchParams.get("limit"));

  const [total, conversations] = await Promise.all([
    prisma.conversation.count(),
    prisma.conversation.findMany({
      orderBy: { updatedAt: "desc" },
      take: limit,
      include: {
        images: { orderBy: { createdAt: "desc" }, take: 1 },
        _count: { select: { jobs: { where: { status: { in: ["pending", "running"] } } } } },
      },
    }),
  ]);

  return NextResponse.json({
    items: conversations.map((c) => ({
      id: c.id,
      title: c.title,
      model: c.model,
      status: c.status,
      settings: JSON.parse(c.settingsJson),
      tags: JSON.parse(c.tagsJson),
      lastInteractionId: c.lastInteractionId,
      updatedAt: c.updatedAt.toISOString(),
      createdAt: c.createdAt.toISOString(),
      latestThumbUrl: c.images[0]
        ? c.images[0].thumbPath
          ? `/api/images/${c.images[0].id}/thumb`
          : `/api/images/${c.images[0].id}/file`
        : null,
      activeJobCount: c._count.jobs,
    })),
    total,
    limit,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = createConversationSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  }
  const conversation = await prisma.conversation.create({
    data: {
      model: parsed.data.model ?? DEFAULT_MODEL,
      title: parsed.data.title ?? "New conversation",
      settingsJson: JSON.stringify(parsed.data.settings ?? DEFAULT_PARAMS),
    },
  });
  return NextResponse.json({
    id: conversation.id,
    title: conversation.title,
    model: conversation.model,
    status: conversation.status,
    settings: JSON.parse(conversation.settingsJson),
    createdAt: conversation.createdAt.toISOString(),
  });
}
