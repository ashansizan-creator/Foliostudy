import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { QuizQuestion } from "@/types/app";
import type { Json } from "@/types/database";

const patchWeakSpotSchema = z.object({
  id: z.string().uuid(),
  resolved: z.boolean(),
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

    const { data: weakSpots, error } = await supabase
      .from("weak_spots")
      .select("*")
      .eq("course_id", courseId)
      .eq("resolved", false)
      .order("miss_count", { ascending: false })
      .order("updated_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ weakSpots: weakSpots ?? [] });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load weak spots.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/courses/[courseId]/weak-spots
 * Instantly creates a focused "Weak Spots Drill" quiz from unresolved weak spots.
 */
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

    const body = (await request.json().catch(() => ({}))) as {
      limit?: number;
    };
    const maxQuestions = Math.min(15, Math.max(1, Number(body.limit) || 10));

    const { data: spots, error: spotsErr } = await supabase
      .from("weak_spots")
      .select("*")
      .eq("course_id", courseId)
      .eq("resolved", false)
      .order("miss_count", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(maxQuestions);

    if (spotsErr) {
      return NextResponse.json({ error: spotsErr.message }, { status: 500 });
    }

    if (!spots || spots.length === 0) {
      return NextResponse.json(
        { error: "No active weak spots to drill right now!" },
        { status: 400 }
      );
    }

    const questions: QuizQuestion[] = spots.map((s, idx) => {
      const q = s.question as unknown as QuizQuestion;
      return {
        ...q,
        id: `ws-${idx + 1}`,
      };
    });

    const hasExamProblems = questions.some((q) => q.type === "exam_problem");
    const uniqueTypes = Array.from(new Set(questions.map((q) => q.type)));

    const { data: quiz, error: createErr } = await supabase
      .from("quizzes")
      .insert({
        course_id: courseId,
        user_id: user.id,
        title: `Weak Spots Drill (${questions.length} question${questions.length === 1 ? "" : "s"})`,
        mode: hasExamProblems ? "uni_exam" : "quick_drill",
        past_exam_style_used: false,
        difficulty: "medium",
        question_types: uniqueTypes,
        source_document_ids: [],
        questions: questions as unknown as NonNullable<Json>,
      })
      .select()
      .single();

    if (createErr || !quiz) {
      return NextResponse.json(
        { error: createErr?.message ?? "Failed to create weak-spot drill" },
        { status: 500 }
      );
    }

    return NextResponse.json({ quiz }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to launch weak spots drill.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = patchWeakSpotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid weak spot update." },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("weak_spots")
      .update({ resolved: parsed.data.resolved })
      .eq("id", parsed.data.id)
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Weak spot not found" },
        { status: error ? 500 : 404 }
      );
    }

    return NextResponse.json({ weakSpot: data });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update weak spot.";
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

    const { error } = await supabase.from("weak_spots").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete weak spot.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
