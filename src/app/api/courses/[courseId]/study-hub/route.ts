import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateStudyMaterial } from "@/lib/gemini/study-hub";
import { getCategoryMeta } from "@/types/app";

const generateStudySchema = z.object({
  type: z.enum(["summary", "formula_sheet"]),
  categoryFilter: z
    .enum(["all", "textbook", "slides", "past_exam", "notes"])
    .default("all"),
  documentIds: z.array(z.string().uuid()).optional(),
  focusTopic: z.string().trim().max(250).optional(),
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

    const { data: materials, error } = await supabase
      .from("study_materials")
      .select("*")
      .eq("course_id", courseId)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ materials: materials ?? [] });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Study Hub items.";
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

    const body = await request.json().catch(() => null);
    const parsed = generateStudySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Invalid study guide configuration.",
        },
        { status: 400 }
      );
    }

    const { data: course, error: courseErr } = await supabase
      .from("courses")
      .select("id, name")
      .eq("id", courseId)
      .single();

    if (courseErr || !course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const { data: allReadyDocs } = await supabase
      .from("documents")
      .select("*")
      .eq("course_id", courseId)
      .eq("status", "ready");

    const readyDocs = allReadyDocs ?? [];
    if (readyDocs.length === 0) {
      return NextResponse.json(
        {
          error:
            "Upload and index at least one PDF before generating Study Hub notes.",
        },
        { status: 400 }
      );
    }

    let scopedDocs = readyDocs;
    let sourceScope = "All Course PDFs";

    if (parsed.data.documentIds && parsed.data.documentIds.length > 0) {
      const idSet = new Set(parsed.data.documentIds);
      scopedDocs = readyDocs.filter((d) => idSet.has(d.id));
      sourceScope =
        scopedDocs.length === 1
          ? scopedDocs[0].title
          : `${scopedDocs.length} Selected PDFs`;
    } else if (parsed.data.categoryFilter !== "all") {
      scopedDocs = readyDocs.filter(
        (d) => (d.category || "textbook") === parsed.data.categoryFilter
      );
      sourceScope = `${getCategoryMeta(parsed.data.categoryFilter).pluralLabel} Only`;
    }

    if (scopedDocs.length === 0) {
      return NextResponse.json(
        {
          error:
            "No indexed PDFs match that category or selection. Pick another scope or upload a PDF first.",
        },
        { status: 400 }
      );
    }

    const docTitleById = new Map(scopedDocs.map((d) => [d.id, d.title]));
    const contextBlocks: string[] = [];
    const seenChunkIds = new Set<string>();

    if (parsed.data.focusTopic) {
      const { data: matched } = await supabase.rpc("search_course_chunks", {
        query_text: parsed.data.focusTopic,
        match_course_id: courseId,
        filter_document_ids: scopedDocs.map((d) => d.id),
        match_count: 24,
      });

      for (const c of matched ?? []) {
        seenChunkIds.add(c.id);
        contextBlocks.push(
          `[Document: "${c.document_title}", Page ${c.page_number}]\n${c.content}`
        );
      }
    }

    if (contextBlocks.length < 6) {
      const { data: poolRows } = await supabase
        .from("document_chunks")
        .select("id, document_id, page_number, chunk_index, content")
        .in(
          "document_id",
          scopedDocs.map((d) => d.id)
        )
        .order("document_id", { ascending: true })
        .order("chunk_index", { ascending: true })
        .limit(500);

      const pool = poolRows ?? [];
      const maxChunks = 26;
      const step = Math.max(1, Math.floor(pool.length / maxChunks));
      for (
        let i = 0;
        i < pool.length && contextBlocks.length < maxChunks;
        i += step
      ) {
        const c = pool[i];
        if (seenChunkIds.has(c.id)) continue;
        seenChunkIds.add(c.id);
        const title = docTitleById.get(c.document_id) ?? "Course PDF";
        contextBlocks.push(
          `[Document: "${title}", Page ${c.page_number}]\n${c.content}`
        );
      }
    }

    if (contextBlocks.length === 0) {
      return NextResponse.json(
        {
          error:
            "No indexed text chunks were found for the selected PDFs. Make sure the PDFs finished indexing.",
        },
        { status: 400 }
      );
    }

    const generated = await generateStudyMaterial({
      courseName: course.name,
      type: parsed.data.type,
      sourceScope,
      focusTopic: parsed.data.focusTopic,
      contextBlocks,
    });

    const { data: saved, error: saveErr } = await supabase
      .from("study_materials")
      .insert({
        course_id: courseId,
        user_id: user.id,
        type: parsed.data.type,
        title: generated.title,
        topic: parsed.data.focusTopic || null,
        source_scope: sourceScope,
        source_document_ids: scopedDocs.map((d) => d.id),
        content: generated.content,
      })
      .select()
      .single();

    if (saveErr || !saved) {
      return NextResponse.json(
        { error: saveErr?.message ?? "Failed to save study material." },
        { status: 500 }
      );
    }

    return NextResponse.json({ material: saved }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate study material.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }

    const { error } = await supabase
      .from("study_materials")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete study material.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
