import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ documentId: string }> }
) {
  try {
    const { documentId } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: doc, error } = await supabase
      .from("documents")
      .select("*")
      .eq("id", documentId)
      .single();

    if (error || !doc) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    if (!doc.storage_path) {
      return NextResponse.json(
        {
          error:
            "Raw PDF preview is not available for browser-indexed textbooks (only indexed text is stored).",
        },
        { status: 404 }
      );
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from("course-pdfs")
      .createSignedUrl(doc.storage_path, 3600);

    if (signErr || !signed?.signedUrl) {
      return NextResponse.json(
        { error: signErr?.message ?? "Failed to create preview link" },
        { status: 500 }
      );
    }

    return NextResponse.json({ document: doc, signedUrl: signed.signedUrl });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch document preview.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ documentId: string }> }
) {
  try {
    const { documentId } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: doc, error: fetchError } = await supabase
      .from("documents")
      .select("storage_path")
      .eq("id", documentId)
      .single();

    if (fetchError || !doc) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    if (doc.storage_path) {
      await supabase.storage.from("course-pdfs").remove([doc.storage_path]);
    }

    const { error: deleteErr } = await supabase
      .from("documents")
      .delete()
      .eq("id", documentId);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
