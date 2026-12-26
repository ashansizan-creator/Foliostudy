import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateConceptVisual } from "@/lib/gemini/visualize";
import type { Json } from "@/types/database";

const visualizeSchema = z.object({
  messageId: z.string().optional().nullable(),
  messageContent: z.string().trim().min(10, "Not enough message content to visualize.").max(12000),
  userQuestion: z.string().trim().max(2000).optional(),
});

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const parsed = visualizeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid visualize request." },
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

    const visual = await generateConceptVisual({
      courseName: course.name,
      messageContent: parsed.data.messageContent,
      userQuestion: parsed.data.userQuestion,
    });

    // Persist generated visual on chat_messages when messageId is a saved UUID
    if (parsed.data.messageId && UUID_REGEX.test(parsed.data.messageId)) {
      await supabase
        .from("chat_messages")
        .update({ visual: visual as unknown as NonNullable<Json> })
        .eq("id", parsed.data.messageId);
    }

    return NextResponse.json({ visual }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate concept visual.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
