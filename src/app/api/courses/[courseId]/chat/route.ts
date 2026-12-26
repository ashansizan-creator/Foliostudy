import { NextResponse } from "next/server";
import { z } from "zod";
import type { Content, Part } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import { GEMINI_CHAT_MODEL, getGeminiClient } from "@/lib/gemini/client";
import { ensureGeminiFileUri } from "@/lib/gemini/files";
import type { ChatCitation } from "@/types/app";
import type { Json } from "@/types/database";

const chatPayloadSchema = z.object({
  message: z.string().trim().min(1).max(8000),
  sessionId: z.string().uuid().optional().nullable(),
  selectedDocumentIds: z.array(z.string().uuid()).optional().nullable(),
});

interface RetrievedChunk {
  id: string;
  document_id: string;
  document_title: string;
  page_number: number;
  content: string;
  rank?: number;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ courseId: string }> }
) {
  const { courseId } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = chatPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid chat request" },
      { status: 400 }
    );
  }

  const { message, selectedDocumentIds } = parsed.data;
  const filterDocIds =
    selectedDocumentIds && selectedDocumentIds.length > 0
      ? selectedDocumentIds
      : undefined;

  // Verify course exists
  const { data: course, error: courseErr } = await supabase
    .from("courses")
    .select("id, name, code")
    .eq("id", courseId)
    .single();

  if (courseErr || !course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  // Ensure or create chat session
  let sessionId = parsed.data.sessionId ?? null;
  let sessionTitle = "New Chat";

  if (!sessionId) {
    sessionTitle =
      message.length > 56 ? `${message.slice(0, 53).trim()}...` : message;
    const { data: created, error: createErr } = await supabase
      .from("chat_sessions")
      .insert({
        course_id: courseId,
        user_id: user.id,
        title: sessionTitle,
        selected_document_ids: filterDocIds ?? null,
      })
      .select()
      .single();

    if (createErr || !created) {
      return NextResponse.json(
        { error: createErr?.message ?? "Failed to create chat session" },
        { status: 500 }
      );
    }
    sessionId = created.id;
  } else {
    const { data: existingSession } = await supabase
      .from("chat_sessions")
      .select("id, title")
      .eq("id", sessionId)
      .eq("course_id", courseId)
      .single();

    if (!existingSession) {
      return NextResponse.json(
        { error: "Chat session not found" },
        { status: 404 }
      );
    }
    sessionTitle = existingSession.title;
    if (sessionTitle === "New Chat") {
      const nextTitle =
        message.length > 56 ? `${message.slice(0, 53).trim()}...` : message;
      await supabase
        .from("chat_sessions")
        .update({ title: nextTitle, selected_document_ids: filterDocIds ?? null })
        .eq("id", sessionId);
      sessionTitle = nextTitle;
    }
  }

  // Fetch recent conversation history (last 8 messages)
  const { data: historyRows } = await supabase
    .from("chat_messages")
    .select("role, content")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false })
    .limit(8);

  const priorHistory = (historyRows ?? []).reverse();

  // Save user message immediately
  await supabase.from("chat_messages").insert({
    session_id: sessionId,
    user_id: user.id,
    role: "user",
    content: message,
    citations: [],
  });

  // Check ready documents in scope
  let docsQuery = supabase
    .from("documents")
    .select("*")
    .eq("course_id", courseId)
    .eq("status", "ready");

  if (filterDocIds) {
    docsQuery = docsQuery.in("id", filterDocIds);
  }

  const { data: readyDocs } = await docsQuery;
  const scopedDocs = readyDocs ?? [];
  const scannedDocs = scopedDocs.filter((d) => d.is_scanned);
  const textDocs = scopedDocs.filter((d) => !d.is_scanned);
  const docTitleById = new Map(scopedDocs.map((d) => [d.id, d.title]));

  let citations: ChatCitation[] = [];
  let contextSection = "";
  const fileParts: Part[] = [];

  try {
    // 1. Postgres Full-Text Search over indexed text PDFs
    if (textDocs.length > 0) {
      const { data: matchedChunks, error: rpcErr } = await supabase.rpc(
        "search_course_chunks",
        {
          query_text: message,
          match_course_id: courseId,
          filter_document_ids: filterDocIds,
          match_count: 10,
        }
      );

      if (rpcErr) {
        throw new Error(`Full-text search failed: ${rpcErr.message}`);
      }

      const combined: RetrievedChunk[] = (matchedChunks ?? []).map((c) => ({
        id: c.id,
        document_id: c.document_id,
        document_title: c.document_title,
        page_number: c.page_number,
        content: c.content,
        rank: c.rank,
      }));

      // Fallback for broad/overview queries (e.g. "summarize this PDF") when FTS returns few hits
      if (combined.length < 3) {
        const { data: fallbackPool } = await supabase
          .from("document_chunks")
          .select("id, document_id, page_number, chunk_index, content")
          .in(
            "document_id",
            textDocs.map((d) => d.id)
          )
          .order("document_id", { ascending: true })
          .order("chunk_index", { ascending: true })
          .limit(120);

        const pool = fallbackPool ?? [];
        const seenIds = new Set(combined.map((c) => c.id));
        const needed = 10 - combined.length;
        const step = Math.max(1, Math.floor(pool.length / Math.max(1, needed)));

        for (let i = 0; i < pool.length && combined.length < 10; i += step) {
          const c = pool[i];
          if (seenIds.has(c.id)) continue;
          seenIds.add(c.id);
          combined.push({
            id: c.id,
            document_id: c.document_id,
            document_title: docTitleById.get(c.document_id) ?? "Course PDF",
            page_number: c.page_number,
            content: c.content,
          });
        }
      }

      citations = combined.map((c) => ({
        documentId: c.document_id,
        documentTitle: c.document_title,
        pageNumber: c.page_number,
        excerpt:
          c.content.length > 260
            ? `${c.content.slice(0, 257).trim()}...`
            : c.content,
        similarity:
          typeof c.rank === "number" ? Number(c.rank.toFixed(3)) : undefined,
      }));

      if (combined.length > 0) {
        contextSection = combined
          .map(
            (c, i) =>
              `[Source ${i + 1}: "${c.document_title}", p. ${c.page_number}]\n${c.content}`
          )
          .join("\n\n");
      }
    }

    // 2. Attach scanned / multimodal PDFs via Gemini Files API (if any legacy stored scanned PDFs exist)
    for (const doc of scannedDocs.slice(0, 4)) {
      if (!doc.storage_path) continue;
      const { uri, mimeType } = await ensureGeminiFileUri(supabase, doc);
      fileParts.push({
        fileData: {
          fileUri: uri,
          mimeType,
        },
      });
      citations.push({
        documentId: doc.id,
        documentTitle: doc.title,
        pageNumber: 1,
        excerpt: "Full scanned PDF attached for direct multimodal reading.",
      });
    }

    const ai = getGeminiClient();

    const systemInstruction = [
      `You are a focused, helpful personal AI study tutor for the course "${course.name}"${course.code ? ` (${course.code})` : ""}.`,
      `Answer the student's question grounded strictly in the provided course PDF excerpts and/or attached PDF documents.`,
      `Guidelines:`,
      `- Cite sources inline using the format [Document Title, p. X] whenever referencing facts, definitions, formulas, or claims from the PDFs.`,
      `- Use clean Markdown formatting (headings, bullet lists, tables, and LaTeX math with $...$ or $$...$$ when appropriate).`,
      `- If the uploaded PDFs do not contain enough information to answer the question, explicitly say so instead of fabricating course content, and suggest what document or topic might help.`,
      scopedDocs.length === 0
        ? `- Note: No indexed PDFs are currently selected or uploaded in this course folder. Politely let the user know they should upload PDFs in the Files tab first.`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const contents: Content[] = priorHistory.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    const currentTurnParts: Part[] = [...fileParts];
    if (contextSection) {
      currentTurnParts.push({
        text: `Relevant excerpts retrieved from course PDFs:\n\n${contextSection}\n\nStudent question:\n${message}`,
      });
    } else {
      currentTurnParts.push({ text: message });
    }

    contents.push({
      role: "user",
      parts: currentTurnParts,
    });

    const stream = await ai.models.generateContentStream({
      model: GEMINI_CHAT_MODEL,
      contents,
      config: {
        systemInstruction,
        temperature: 0.3,
      },
    });

    const encoder = new TextEncoder();
    const activeSessionId = sessionId;

    const readable = new ReadableStream({
      async start(controller) {
        let fullText = "";

        const sendEvent = (event: string, data: unknown) => {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };

        try {
          sendEvent("meta", {
            sessionId: activeSessionId,
            sessionTitle,
            citations,
          });

          for await (const chunk of stream) {
            const delta = chunk.text ?? "";
            if (delta) {
              fullText += delta;
              sendEvent("delta", { text: delta });
            }
          }

          const finalText =
            fullText.trim() ||
            "I could not generate a response from the current course materials.";

          // Persist assistant reply
          const { data: savedAssistant } = await supabase
            .from("chat_messages")
            .insert({
              session_id: activeSessionId,
              user_id: user.id,
              role: "assistant",
              content: finalText,
              citations: citations as unknown as NonNullable<Json>,
            })
            .select("id")
            .single();

          await supabase
            .from("chat_sessions")
            .update({ updated_at: new Date().toISOString() })
            .eq("id", activeSessionId);

          sendEvent("done", {
            sessionId: activeSessionId,
            messageId: savedAssistant?.id ?? null,
          });
          controller.close();
        } catch (streamErr) {
          const msg =
            streamErr instanceof Error
              ? streamErr.message
              : "Streaming response failed";
          sendEvent("error", { error: msg });
          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to process chat message.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
