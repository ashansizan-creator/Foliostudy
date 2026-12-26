import { NextResponse } from "next/server";
import { z } from "zod";
import type { Part } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import { ensureGeminiFileUri } from "@/lib/gemini/files";
import { generatePracticeQuiz } from "@/lib/gemini/quizzes";
import type { Json } from "@/types/database";

const generateSchema = z.object({
  mode: z.enum(["quick_drill", "uni_exam"]).default("quick_drill"),
  categoryFilter: z
    .enum(["all", "textbook", "slides", "notes"])
    .default("all"),
  documentIds: z.array(z.string().uuid()).optional(),
  questionCount: z.number().int().min(2).max(20).default(5),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  questionTypes: z
    .array(z.enum(["mcq", "true_false", "short_answer", "exam_problem"]))
    .min(1)
    .default(["mcq"]),
  focusTopic: z.string().trim().max(300).optional(),
});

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
    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid quiz configuration",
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

    // Fetch ALL ready documents in this course so we can separate factual sources from past exams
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
            "Upload and index at least one PDF in this course before generating a practice quiz.",
        },
        { status: 400 }
      );
    }

    const pastExamDocs = readyDocs.filter((d) => d.category === "past_exam");
    const nonExamDocs = readyDocs.filter((d) => d.category !== "past_exam");

    const selectedIds =
      parsed.data.documentIds && parsed.data.documentIds.length > 0
        ? new Set(parsed.data.documentIds)
        : null;

    // 1. Determine factual source PDFs (textbook, slides, notes)
    let contentDocs = nonExamDocs.length > 0 ? nonExamDocs : readyDocs;

    if (selectedIds) {
      const explicitMatches = readyDocs.filter((d) => selectedIds.has(d.id));
      if (explicitMatches.length > 0) {
        contentDocs = explicitMatches;
      }
    } else if (parsed.data.categoryFilter !== "all") {
      const catMatches = contentDocs.filter(
        (d) => (d.category || "textbook") === parsed.data.categoryFilter
      );
      if (catMatches.length === 0) {
        return NextResponse.json(
          {
            error: `No indexed PDFs found in the "${parsed.data.categoryFilter}" category. Choose another category or upload a PDF first.`,
          },
          { status: 400 }
        );
      }
      contentDocs = catMatches;
    }

    const textDocs = contentDocs.filter((d) => !d.is_scanned);
    const scannedDocs = contentDocs.filter((d) => d.is_scanned);
    const docTitleById = new Map(readyDocs.map((d) => [d.id, d.title]));

    const contextBlocks: string[] = [];
    const fileParts: Part[] = [];

    if (textDocs.length > 0) {
      const seenChunkIds = new Set<string>();

      if (parsed.data.focusTopic) {
        const { data: matched } = await supabase.rpc("search_course_chunks", {
          query_text: parsed.data.focusTopic,
          match_course_id: courseId,
          filter_document_ids: textDocs.map((d) => d.id),
          match_count: 22,
        });

        for (const chunk of matched ?? []) {
          seenChunkIds.add(chunk.id);
          contextBlocks.push(
            `[Document: "${chunk.document_title}", Page ${chunk.page_number}]\n${chunk.content}`
          );
        }
      }

      if (contextBlocks.length < 6) {
        const { data: allChunks } = await supabase
          .from("document_chunks")
          .select("id, document_id, page_number, chunk_index, content")
          .in(
            "document_id",
            textDocs.map((d) => d.id)
          )
          .order("document_id", { ascending: true })
          .order("chunk_index", { ascending: true })
          .limit(450);

        const pool = allChunks ?? [];
        const maxChunks = parsed.data.mode === "uni_exam" ? 26 : 22;
        const step = Math.max(1, Math.floor(pool.length / maxChunks));
        const startOffset =
          step > 1 ? Math.floor(Math.random() * Math.min(step, pool.length)) : 0;

        for (
          let i = startOffset;
          i < pool.length && contextBlocks.length < maxChunks;
          i += step
        ) {
          const c = pool[i];
          if (seenChunkIds.has(c.id)) continue;
          seenChunkIds.add(c.id);
          const docTitle = docTitleById.get(c.document_id) ?? "Course PDF";
          contextBlocks.push(
            `[Document: "${docTitle}", Page ${c.page_number}]\n${c.content}`
          );
        }
      }
    }

    // 2. Automatically pull style/difficulty samples from past_exam PDFs if present
    const pastExamStyleBlocks: string[] = [];
    const textPastExams = pastExamDocs.filter((d) => !d.is_scanned);
    if (textPastExams.length > 0) {
      const { data: examChunks } = await supabase
        .from("document_chunks")
        .select("document_id, page_number, chunk_index, content")
        .in(
          "document_id",
          textPastExams.map((d) => d.id)
        )
        .order("document_id", { ascending: true })
        .order("chunk_index", { ascending: true })
        .limit(120);

      const examPool = examChunks ?? [];
      const maxExamSamples = 8;
      const examStep = Math.max(1, Math.floor(examPool.length / maxExamSamples));
      const examOffset =
        examStep > 1
          ? Math.floor(Math.random() * Math.min(examStep, examPool.length))
          : 0;

      for (
        let i = examOffset;
        i < examPool.length && pastExamStyleBlocks.length < maxExamSamples;
        i += examStep
      ) {
        const c = examPool[i];
        const title = docTitleById.get(c.document_id) ?? "Past Exam";
        pastExamStyleBlocks.push(
          `[Past Exam Style Reference: "${title}", Page ${c.page_number}]\n${c.content}`
        );
      }
    }

    for (const doc of scannedDocs.slice(0, 3)) {
      if (!doc.storage_path) continue;
      const { uri, mimeType } = await ensureGeminiFileUri(supabase, doc);
      fileParts.push({
        fileData: { fileUri: uri, mimeType },
      });
    }

    const resolvedTypes =
      parsed.data.mode === "uni_exam"
        ? (["exam_problem"] as const)
        : parsed.data.questionTypes;

    const generated = await generatePracticeQuiz({
      courseName: course.name,
      mode: parsed.data.mode,
      difficulty: parsed.data.difficulty,
      questionCount: parsed.data.questionCount,
      questionTypes: [...resolvedTypes],
      focusTopic: parsed.data.focusTopic,
      contextBlocks,
      pastExamStyleBlocks,
      fileParts,
    });

    const { data: savedQuiz, error: saveErr } = await supabase
      .from("quizzes")
      .insert({
        course_id: courseId,
        user_id: user.id,
        title: generated.title,
        mode: parsed.data.mode,
        past_exam_style_used: pastExamStyleBlocks.length > 0,
        difficulty: parsed.data.difficulty,
        question_types: [...resolvedTypes],
        source_document_ids: contentDocs.map((d) => d.id),
        questions: generated.questions as unknown as NonNullable<Json>,
      })
      .select()
      .single();

    if (saveErr || !savedQuiz) {
      return NextResponse.json(
        { error: saveErr?.message ?? "Failed to save quiz" },
        { status: 500 }
      );
    }

    return NextResponse.json({ quiz: savedQuiz }, { status: 201 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to generate practice quiz.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
