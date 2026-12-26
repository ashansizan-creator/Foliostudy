import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB (parsed client-side)

const initDocumentSchema = z.object({
  fileName: z.string().trim().min(1, "File name is required").max(300),
  title: z.string().trim().min(1).max(300).optional(),
  fileSize: z
    .number()
    .int()
    .min(1, "PDF file cannot be empty.")
    .max(MAX_FILE_SIZE_BYTES, "PDF file exceeds the 500 MB limit."),
  pageCount: z.number().int().min(1).max(20000),
  category: z
    .enum(["textbook", "slides", "past_exam", "notes"])
    .optional()
    .default("textbook"),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: documents, error } = await supabase
      .from("documents")
      .select("*")
      .eq("course_id", courseId)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ documents: documents ?? [] });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load course documents.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: course, error: courseError } = await supabase
      .from("courses")
      .select("id")
      .eq("id", courseId)
      .single();

    if (courseError || !course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const parsed = initDocumentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid document metadata.",
        },
        { status: 400 }
      );
    }

    const { fileName, fileSize, pageCount, category } = parsed.data;
    const title =
      parsed.data.title?.trim() ||
      fileName.replace(/\.pdf$/i, "").trim() ||
      "Untitled PDF";

    const { data: document, error: insertError } = await supabase
      .from("documents")
      .insert({
        course_id: courseId,
        user_id: user.id,
        title,
        file_name: fileName,
        storage_path: null,
        file_size: fileSize,
        page_count: pageCount,
        category,
        is_scanned: false,
        status: "processing",
      })
      .select()
      .single();

    if (insertError || !document) {
      return NextResponse.json(
        {
          error: insertError?.message ?? "Failed to initialize document record.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({ document }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unexpected server error while initializing PDF document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
