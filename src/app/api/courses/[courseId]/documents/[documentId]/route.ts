import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const updateDocumentSchema = z
  .object({
    status: z.enum(["ready", "error"]).optional(),
    pageCount: z.number().int().min(0).optional(),
    errorMessage: z.string().max(1000).optional().nullable(),
    category: z.enum(["textbook", "slides", "past_exam", "notes"]).optional(),
  })
  .refine(
    (d) =>
      d.status !== undefined ||
      d.pageCount !== undefined ||
      d.category !== undefined,
    { message: "At least one field to update is required." }
  );

export async function PATCH(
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

    const body = await request.json().catch(() => null);
    const parsed = updateDocumentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid document update." },
        { status: 400 }
      );
    }

    const updatePayload: {
      status?: "ready" | "error";
      page_count?: number;
      error_message?: string | null;
      category?: string;
    } = {};

    if (parsed.data.status !== undefined) {
      updatePayload.status = parsed.data.status;
      updatePayload.error_message =
        parsed.data.status === "ready"
          ? null
          : parsed.data.errorMessage ?? "Indexing failed.";
    }

    if (typeof parsed.data.pageCount === "number") {
      updatePayload.page_count = parsed.data.pageCount;
    }

    if (parsed.data.category !== undefined) {
      updatePayload.category = parsed.data.category;
    }

    const { data: document, error } = await supabase
      .from("documents")
      .update(updatePayload)
      .eq("id", documentId)
      .eq("course_id", courseId)
      .select()
      .single();

    if (error || !document) {
      return NextResponse.json(
        { error: error?.message ?? "Document not found." },
        { status: error ? 500 : 404 }
      );
    }

    return NextResponse.json({ document });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
