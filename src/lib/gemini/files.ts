import type { SupabaseClient } from "@supabase/supabase-js";
import type { CourseDocument, Database } from "@/types/database";
import { getGeminiClient } from "./client";

export async function uploadBufferToGeminiFiles(
  buffer: ArrayBuffer | Uint8Array,
  displayName: string
): Promise<{ uri: string; name: string; expiresAt: string }> {
  const ai = getGeminiClient();
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });

  let uploaded = await ai.files.upload({
    file: blob,
    config: {
      mimeType: "application/pdf",
      displayName,
    },
  });

  // Poll briefly if file is still processing on Gemini side
  let attempts = 0;
  while (uploaded.state === "PROCESSING" && uploaded.name && attempts < 15) {
    await new Promise((r) => setTimeout(r, 1500));
    uploaded = await ai.files.get({ name: uploaded.name });
    attempts++;
  }

  if (!uploaded.uri || !uploaded.name || uploaded.state === "FAILED") {
    throw new Error("Gemini Files API failed to process the PDF.");
  }

  const expiresAt =
    uploaded.expirationTime ??
    new Date(Date.now() + 46 * 60 * 60 * 1000).toISOString();

  return {
    uri: uploaded.uri,
    name: uploaded.name,
    expiresAt,
  };
}

export async function ensureGeminiFileUri(
  supabase: SupabaseClient<Database>,
  doc: CourseDocument
): Promise<{ uri: string; mimeType: string }> {
  // Reuse cached URI if it still has at least 30 minutes before expiry
  if (doc.gemini_file_uri && doc.gemini_file_expires_at) {
    const expiryMs = new Date(doc.gemini_file_expires_at).getTime();
    if (expiryMs - Date.now() > 30 * 60 * 1000) {
      return { uri: doc.gemini_file_uri, mimeType: "application/pdf" };
    }
  }

  if (!doc.storage_path) {
    throw new Error(
      "This document was indexed locally in the browser and does not have a raw PDF stored in Supabase Storage."
    );
  }

  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from("course-pdfs")
    .download(doc.storage_path);

  if (downloadError || !fileBlob) {
    throw new Error(
      `Failed to download PDF from Supabase Storage: ${downloadError?.message ?? "unknown error"}`
    );
  }

  const arrayBuffer = await fileBlob.arrayBuffer();
  const uploaded = await uploadBufferToGeminiFiles(arrayBuffer, doc.file_name);

  await supabase
    .from("documents")
    .update({
      gemini_file_uri: uploaded.uri,
      gemini_file_name: uploaded.name,
      gemini_file_expires_at: uploaded.expiresAt,
    })
    .eq("id", doc.id);

  return { uri: uploaded.uri, mimeType: "application/pdf" };
}
