import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { estimateImageCost, PRICING_LAST_VERIFIED } from "@/lib/pricing";

export const dynamic = "force-dynamic";

interface Bucket {
  images: number;
  jobs: number;
  estUsd: number;
  /** Images whose model/size combo had no price (excluded from estUsd). */
  unpriced: number;
}

const emptyBucket = (): Bucket => ({ images: 0, jobs: 0, estUsd: 0, unpriced: 0 });

/** Local-date key (YYYY-MM-DD) — single-timezone personal app. */
const dayKey = (d: Date): string => {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

export async function GET() {
  const [images, jobs, imageBytes, uploadBytes] = await Promise.all([
    prisma.image.findMany({
      select: {
        createdAt: true,
        model: true,
        job: { select: { paramsJson: true } },
      },
    }),
    prisma.job.findMany({ select: { createdAt: true } }),
    prisma.image.aggregate({ _sum: { sizeBytes: true } }),
    prisma.upload.aggregate({ _sum: { sizeBytes: true } }),
  ]);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const d7 = new Date(startOfToday.getTime() - 6 * 86_400_000);
  const d30 = new Date(startOfToday.getTime() - 29 * 86_400_000);

  const buckets = {
    today: emptyBucket(),
    last7d: emptyBucket(),
    last30d: emptyBucket(),
    allTime: emptyBucket(),
  };
  const perModel = new Map<string, { images: number; estUsd: number; unpriced: number }>();
  // Seed every day of the last 30 so the chart has a continuous axis.
  const perDay = new Map<string, { images: number; estUsd: number }>();
  for (let i = 0; i < 30; i++) {
    perDay.set(dayKey(new Date(d30.getTime() + i * 86_400_000)), { images: 0, estUsd: 0 });
  }

  const addTo = (bucket: Bucket, cost: number | null) => {
    bucket.images++;
    if (cost == null) bucket.unpriced++;
    else bucket.estUsd += cost;
  };

  for (const img of images) {
    let size = "";
    try {
      size = (JSON.parse(img.job.paramsJson) as { imageSize?: string }).imageSize ?? "";
    } catch {
      /* unparseable params -> unpriced */
    }
    const cost = estimateImageCost(img.model, size);

    addTo(buckets.allTime, cost);
    if (img.createdAt >= d30) addTo(buckets.last30d, cost);
    if (img.createdAt >= d7) addTo(buckets.last7d, cost);
    if (img.createdAt >= startOfToday) addTo(buckets.today, cost);

    const m = perModel.get(img.model) ?? { images: 0, estUsd: 0, unpriced: 0 };
    m.images++;
    if (cost == null) m.unpriced++;
    else m.estUsd += cost;
    perModel.set(img.model, m);

    const day = perDay.get(dayKey(img.createdAt));
    if (day) {
      day.images++;
      day.estUsd += cost ?? 0;
    }
  }

  for (const job of jobs) {
    buckets.allTime.jobs++;
    if (job.createdAt >= d30) buckets.last30d.jobs++;
    if (job.createdAt >= d7) buckets.last7d.jobs++;
    if (job.createdAt >= startOfToday) buckets.today.jobs++;
  }

  return NextResponse.json({
    ...buckets,
    perModel: [...perModel.entries()]
      .map(([model, v]) => ({ model, ...v }))
      .sort((a, b) => b.estUsd - a.estUsd),
    perDay: [...perDay.entries()].map(([date, v]) => ({ date, ...v })),
    storageBytes:
      (imageBytes._sum.sizeBytes ?? 0) + (uploadBytes._sum.sizeBytes ?? 0),
    pricingLastVerified: PRICING_LAST_VERIFIED,
  });
}
