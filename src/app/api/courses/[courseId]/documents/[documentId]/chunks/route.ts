import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const MAX_BATCH_CHUNKS = 200;
const MAX_BATCH_BYTES = 950_000; // < 1 MB hard ceiling

const chunkItemSchema = z.object({
  pageNumber: z.number().int().min(1),
  chunkIndex: z.number().int().min(0),
  content: z.string().trim().min(1).max(6000),
});

const batchSchema = z.object({
  chunks: z
    .array(chunkItemSchema)
    .min(1, "Chunk batch cannot be empty.")
    .max(MAX_BATCH_CHUNKS, `At most ${MAX_BATCH_CHUNKS} chunks per batch.`),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ courseId: string; documentId: string }> }
) {
  try {
    const { courseId, documentId } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_BATCH_BYTES) {
      return NextResponse.json(
        { error: "Chunk batch exceeds the 1 MB per-request limit." },
        { status: 413 }
      );
    }

    let jsonBody: unknown = null;
    try {
      jsonBody = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Malformed JSON payload in chunk batch." },
        { status: 400 }
      );
    }

    const parsed = batchSchema.safeParse(jsonBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid chunk batch." },
        { status: 400 }
      );
    }

    // Verify document exists and belongs to the authenticated user & course
    const { data: doc, error: docErr } = await supabase
      .from("documents")
      .select("id, course_id")
      .eq("id", documentId)
      .eq("course_id", courseId)
      .single();

    if (docErr || !doc) {
      return NextResponse.json(
        { error: "Document not found in this course." },
        { status: 404 }
      );
    }

    // Save chunks directly — Postgres automatically indexes the generated tsvector column
    const rows = parsed.data.chunks.map((chunk) => ({
      document_id: documentId,
      course_id: courseId,
      user_id: user.id,
      page_number: chunk.pageNumber,
      chunk_index: chunk.chunkIndex,
      content: chunk.content,
    }));

    const { error: insertErr } = await supabase
      .from("document_chunks")
      .insert(rows);

    if (insertErr) {
      return NextResponse.json(
        { error: `Failed to store text chunks: ${insertErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ insertedCount: rows.length }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save chunk batch.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
