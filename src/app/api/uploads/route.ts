import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { serializeUpload } from "@/lib/serialize";
import { writeUpload } from "@/lib/storage";
import { MAX_UPLOAD_BYTES, UPLOAD_MIME_TYPES } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }

  const files = [...form.values()].filter((v): v is File => v instanceof File);
  if (files.length === 0) {
    return NextResponse.json({ error: "No files provided" }, { status: 400 });
  }

  const uploads = [];
  for (const file of files) {
    if (!UPLOAD_MIME_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: `"${file.name}": unsupported type ${file.type || "unknown"}. Use PNG, JPEG, or WebP.` },
        { status: 400 }
      );
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB — the limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` },
        { status: 400 }
      );
    }
    const id = randomUUID();
    const buffer = Buffer.from(await file.arrayBuffer());
    const filePath = await writeUpload(id, file.type, buffer);
    const upload = await prisma.upload.create({
      data: {
        id,
        filePath,
        mimeType: file.type,
        sizeBytes: file.size,
        originalName: file.name || "upload",
      },
    });
    uploads.push(serializeUpload(upload));
  }

  return NextResponse.json({ uploads });
}
