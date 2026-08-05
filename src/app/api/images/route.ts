import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { serializeImage } from "@/lib/serialize";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 60;

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const model = url.searchParams.get("model");
  const conversationId = url.searchParams.get("conversationId");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const tag = url.searchParams.get("tag");
  const starred = url.searchParams.get("starred");

  const where = {
    ...(model ? { model } : {}),
    ...(conversationId ? { conversationId } : {}),
    // Exact match on the JSON-encoded tag; tags can't contain '"' (validation),
    // so the quoted substring can't false-positive.
    ...(tag ? { tagsJson: { contains: `"${tag}"` } } : {}),
    ...(starred === "1" ? { starred: true } : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
          },
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    prisma.image.count({ where }),
    prisma.image.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);

  return NextResponse.json({
    items: items.map(serializeImage),
    total,
    page,
    pageSize: PAGE_SIZE,
  });
}
