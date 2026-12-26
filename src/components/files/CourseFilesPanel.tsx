"use client";

import { useState, useRef } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileText,
  Loader2,
  NotebookPen,
  Presentation,
  ScanEye,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import type { CourseDocument } from "@/types/database";
import {
  DOCUMENT_CATEGORIES,
  getCategoryMeta,
  type DocumentCategory,
} from "@/types/app";
import { ApiError, safeFetchJson } from "@/lib/http";
import { batchChunksBySize, chunkPdfPages } from "@/lib/pdf/chunk";
import { extractPdfPagesInBrowser } from "@/lib/pdf/client-extract";

interface CourseFilesPanelProps {
  courseId: string;
  documents: CourseDocument[];
  onDocumentsChange: (next: CourseDocument[]) => void;
}

type UploadPhase = "extracting" | "indexing" | "rate_limited" | "done" | "error";

interface UploadItem {
  id: string;
  fileName: string;
  phase: UploadPhase;
  percent: number;
  label: string;
  detail?: string;
}

const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB
const MAX_RATE_LIMIT_RETRIES_PER_BATCH = 10;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function CategoryIcon({
  category,
  className = "w-3.5 h-3.5",
}: {
  category: DocumentCategory;
  className?: string;
}) {
  switch (category) {
    case "textbook":
      return <BookOpen className={className} />;
    case "slides":
      return <Presentation className={className} />;
    case "past_exam":
      return <ClipboardList className={className} />;
    case "notes":
      return <NotebookPen className={className} />;
  }
}

async function waitWithCountdown(
  totalSeconds: number,
  signal: AbortSignal,
  onTick: (remainingSeconds: number) => void
): Promise<void> {
  let remaining = Math.max(1, Math.ceil(totalSeconds));
  onTick(remaining);

  while (remaining > 0) {
    if (signal.aborted) {
      throw new DOMException("Upload cancelled", "AbortError");
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, 1000);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException("Upload cancelled", "AbortError"));
      };
      signal.addEventListener("abort", onAbort, { once: true });
    });
    remaining -= 1;
    if (remaining > 0) {
      onTick(remaining);
    }
  }
}

export function CourseFilesPanel({
  courseId,
  documents,
  onDocumentsChange,
}: CourseFilesPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const [dragOver, setDragOver] = useState(false);
  const [uploadCategory, setUploadCategory] =
    useState<DocumentCategory>("textbook");
  const [activeFilter, setActiveFilter] = useState<"all" | DocumentCategory>(
    "all"
  );
  const [updatingCategoryId, setUpdatingCategoryId] = useState<string | null>(
    null
  );
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    url: string;
  } | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const filteredDocuments =
    activeFilter === "all"
      ? documents
      : documents.filter((d) => (d.category || "textbook") === activeFilter);

  const countByCategory = new Map<DocumentCategory, number>();
  for (const d of documents) {
    const cat = (d.category || "textbook") as DocumentCategory;
    countByCategory.set(cat, (countByCategory.get(cat) ?? 0) + 1);
  }

  function updateUpload(id: string, patch: Partial<UploadItem>) {
    setUploads((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  }

  function handleCancelUpload(id: string) {
    const controller = abortControllersRef.current.get(id);
    if (controller) {
      controller.abort();
    }
  }

  async function refreshDocuments() {
    try {
      const data = await safeFetchJson<{ documents?: CourseDocument[] }>(
        `/api/courses/${courseId}/documents`
      );
      onDocumentsChange(data.documents ?? []);
    } catch {
      // Keep current list if background refresh fails
    }
  }

  async function handleCategoryChange(
    doc: CourseDocument,
    nextCategory: DocumentCategory
  ) {
    if ((doc.category || "textbook") === nextCategory) return;
    setErrorBanner(null);
    setUpdatingCategoryId(doc.id);

    const previous = documents;
    onDocumentsChange(
      documents.map((d) =>
        d.id === doc.id ? { ...d, category: nextCategory } : d
      )
    );

    try {
      await safeFetchJson<{ document: CourseDocument }>(
        `/api/courses/${courseId}/documents/${doc.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ category: nextCategory }),
        }
      );
    } catch (err) {
      onDocumentsChange(previous);
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to update PDF category"
      );
    } finally {
      setUpdatingCategoryId(null);
    }
  }

  async function processSinglePdf(
    file: File,
    itemId: string,
    selectedCategory: DocumentCategory
  ) {
    const controller = new AbortController();
    abortControllersRef.current.set(itemId, controller);
    let createdDocId: string | null = null;

    try {
      if (file.size === 0) {
        throw new Error("PDF file is empty.");
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        throw new Error(
          `File is ${formatFileSize(file.size)}, which exceeds the 500 MB limit.`
        );
      }

      // 1. Extract text page-by-page locally in the browser using pdfjs-dist
      updateUpload(itemId, {
        phase: "extracting",
        percent: 2,
        label: "Extracting pages...",
        detail: "Opening PDF locally in browser...",
      });

      const extracted = await extractPdfPagesInBrowser(file, {
        signal: controller.signal,
        onProgress: ({ currentPage, totalPages }) => {
          const pct =
            totalPages > 0
              ? Math.max(2, Math.round((currentPage / totalPages) * 40))
              : 10;
          updateUpload(itemId, {
            phase: "extracting",
            percent: pct,
            label: "Extracting pages...",
            detail: `Page ${currentPage.toLocaleString()} of ${totalPages.toLocaleString()}`,
          });
        },
      });

      if (extracted.totalCharacters < 40) {
        throw new Error(
          "No selectable text was found in this PDF. It appears to be a scanned image-only PDF — run OCR on it first so its text can be indexed."
        );
      }

      // 2. Chunk pages locally & pack into batches (<= 150 chunks & <= 512 KB per request)
      const chunks = chunkPdfPages(extracted.pages);
      if (chunks.length === 0) {
        throw new Error("Could not build readable text chunks from this PDF.");
      }

      const batches = batchChunksBySize(chunks, {
        maxChunks: 150,
        maxBytes: 512_000,
      });

      if (controller.signal.aborted) {
        throw new DOMException("Upload cancelled", "AbortError");
      }

      // 3. Create document metadata record (no raw PDF uploaded!)
      updateUpload(itemId, {
        phase: "indexing",
        percent: 42,
        label: "Indexing chunks...",
        detail: `Preparing ${chunks.length.toLocaleString()} chunks (${batches.length} batch${batches.length === 1 ? "" : "es"})...`,
      });

      const initData = await safeFetchJson<{ document: CourseDocument }>(
        `/api/courses/${courseId}/documents`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            fileName: file.name,
            fileSize: file.size,
            pageCount: extracted.totalPages,
            category: selectedCategory,
          }),
        }
      );

      createdDocId = initData.document.id;
      await refreshDocuments();

      // 4. Send chunk batches sequentially to Postgres FTS
      let indexedChunks = 0;

      for (let b = 0; b < batches.length; b++) {
        const batch = batches[b];
        let batchSaved = false;
        let rateLimitAttempts = 0;

        while (!batchSaved) {
          if (controller.signal.aborted) {
            throw new DOMException("Upload cancelled", "AbortError");
          }

          const currentPct = Math.min(
            98,
            42 + Math.round((indexedChunks / chunks.length) * 56)
          );

          updateUpload(itemId, {
            phase: "indexing",
            percent: currentPct,
            label: "Indexing chunks...",
            detail: `${indexedChunks.toLocaleString()} / ${chunks.length.toLocaleString()} chunks (batch ${b + 1} of ${batches.length})`,
          });

          try {
            await safeFetchJson<{ insertedCount: number }>(
              `/api/courses/${courseId}/documents/${createdDocId}/chunks`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: controller.signal,
                body: JSON.stringify({ chunks: batch }),
              }
            );
            batchSaved = true;
          } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") {
              throw err;
            }

            const isRateLimit =
              err instanceof ApiError &&
              (err.status === 429 || err.code === "RATE_LIMITED");

            if (
              isRateLimit &&
              rateLimitAttempts < MAX_RATE_LIMIT_RETRIES_PER_BATCH
            ) {
              rateLimitAttempts += 1;
              const waitSeconds = err.retryAfterSeconds ?? 60;

              await waitWithCountdown(
                waitSeconds,
                controller.signal,
                (remaining) => {
                  updateUpload(itemId, {
                    phase: "rate_limited",
                    percent: currentPct,
                    label: "Rate limited, waiting to resume...",
                    detail: `Resuming batch ${b + 1} of ${batches.length} in ${remaining}s (${indexedChunks.toLocaleString()} / ${chunks.length.toLocaleString()} chunks saved)`,
                  });
                }
              );
              continue;
            }

            throw err;
          }
        }

        indexedChunks += batch.length;
        const pct = Math.min(
          98,
          42 + Math.round((indexedChunks / chunks.length) * 56)
        );
        updateUpload(itemId, {
          phase: "indexing",
          percent: pct,
          label: "Indexing chunks...",
          detail: `${indexedChunks.toLocaleString()} / ${chunks.length.toLocaleString()} chunks (batch ${b + 1} of ${batches.length})`,
        });
      }

      // 5. Finalize document as 'ready'
      await safeFetchJson<{ document: CourseDocument }>(
        `/api/courses/${courseId}/documents/${createdDocId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "ready",
            pageCount: extracted.totalPages,
          }),
        }
      );

      updateUpload(itemId, {
        phase: "done",
        percent: 100,
        label: "Indexed",
        detail: `${chunks.length.toLocaleString()} chunks across ${extracted.totalPages.toLocaleString()} page${extracted.totalPages === 1 ? "" : "s"}`,
      });
      await refreshDocuments();
    } catch (err) {
      const isAbort =
        err instanceof DOMException && err.name === "AbortError";
      const message = isAbort
        ? "Indexing cancelled."
        : err instanceof Error
          ? err.message
          : "Failed to index PDF.";

      if (createdDocId) {
        if (isAbort) {
          await safeFetchJson(`/api/documents/${createdDocId}`, {
            method: "DELETE",
          }).catch(() => {});
        } else {
          await safeFetchJson(
            `/api/courses/${courseId}/documents/${createdDocId}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                status: "error",
                errorMessage: message.slice(0, 500),
              }),
            }
          ).catch(() => {});
        }
      }

      updateUpload(itemId, {
        phase: "error",
        label: isAbort ? "Cancelled" : "Failed",
        detail: message,
      });
      await refreshDocuments();
    } finally {
      abortControllersRef.current.delete(itemId);
    }
  }

  async function handleFiles(fileList: FileList | File[]) {
    setErrorBanner(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const validFiles = files.filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (validFiles.length < files.length) {
      setErrorBanner(
        "Only PDF files (.pdf) are supported. Non-PDF files were skipped."
      );
    }
    if (validFiles.length === 0) return;

    const chosenCategory = uploadCategory;
    const queueItems: UploadItem[] = validFiles.map((f) => ({
      id: `${f.name}-${Date.now()}-${Math.random()}`,
      fileName: f.name,
      phase: "extracting",
      percent: 0,
      label: "Extracting pages...",
      detail: "Queued...",
    }));
    setUploads((prev) => [...queueItems, ...prev]);

    for (let i = 0; i < validFiles.length; i++) {
      await processSinglePdf(validFiles[i], queueItems[i].id, chosenCategory);
    }
  }

  async function handlePreview(doc: CourseDocument) {
    setPreviewLoadingId(doc.id);
    setErrorBanner(null);
    try {
      const data = await safeFetchJson<{ signedUrl: string }>(
        `/api/documents/${doc.id}`
      );
      setPreviewDoc({ title: doc.title, url: data.signedUrl });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Could not open PDF preview"
      );
    } finally {
      setPreviewLoadingId(null);
    }
  }

  async function handleDelete(doc: CourseDocument) {
    const ok = window.confirm(
      `Remove "${doc.title}" from this course folder? Its indexed chunks will also be deleted.`
    );
    if (!ok) return;

    setDeletingId(doc.id);
    setErrorBanner(null);
    try {
      await safeFetchJson(`/api/documents/${doc.id}`, { method: "DELETE" });
      onDocumentsChange(documents.filter((d) => d.id !== doc.id));
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to delete document"
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {errorBanner && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-3">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-500 hover:text-rose-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pre-upload Category Picker + Drag & Drop Zone */}
      <div className="rounded-2xl bg-white border border-stone-200/90 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Upload As Category
          </span>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
            {DOCUMENT_CATEGORIES.map((cat) => {
              const selected = uploadCategory === cat.value;
              return (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => setUploadCategory(cat.value)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    selected
                      ? `${cat.badgeClass} ring-1 ring-current/30 shadow-2xs`
                      : "border-stone-200 bg-stone-50/70 text-zinc-600 hover:bg-stone-100"
                  }`}
                >
                  <CategoryIcon category={cat.value} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files) {
              handleFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => inputRef.current?.click()}
          className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-all cursor-pointer ${
            dragOver
              ? "border-indigo-500 bg-indigo-50/70"
              : "border-stone-300 bg-stone-50/40 hover:border-indigo-400 hover:bg-stone-50"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                handleFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
            <UploadCloud className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-zinc-900">
            Drop {getCategoryMeta(uploadCategory).pluralLabel.toLowerCase()} here, or tap to browse
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            Up to 500 MB per PDF · Extracted locally in your browser &amp; indexed instantaneously
          </p>
        </div>
      </div>

      {/* Active Upload Progress List */}
      {uploads.length > 0 && (
        <div className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Ingestion Progress
            </span>
            <button
              type="button"
              onClick={() =>
                setUploads((prev) =>
                  prev.filter(
                    (u) =>
                      u.phase === "extracting" ||
                      u.phase === "indexing" ||
                      u.phase === "rate_limited"
                  )
                )
              }
              className="text-xs text-zinc-400 hover:text-zinc-600 cursor-pointer"
            >
              Clear finished
            </button>
          </div>
          {uploads.map((item) => {
            const isActive =
              item.phase === "extracting" ||
              item.phase === "indexing" ||
              item.phase === "rate_limited";
            return (
              <div
                key={item.id}
                className="rounded-xl bg-stone-50 border border-stone-200/70 px-3.5 py-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {(item.phase === "extracting" ||
                      item.phase === "indexing") && (
                      <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
                    )}
                    {item.phase === "rate_limited" && (
                      <Clock className="w-4 h-4 text-amber-600 animate-pulse shrink-0" />
                    )}
                    {item.phase === "done" && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    {item.phase === "error" && (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span className="truncate font-medium text-zinc-800">
                      {item.fileName}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-medium ${
                        item.phase === "error"
                          ? "text-rose-600"
                          : item.phase === "done"
                            ? "text-emerald-700"
                            : item.phase === "rate_limited"
                              ? "text-amber-700"
                              : "text-indigo-700"
                      }`}
                    >
                      {item.label}
                      {isActive ? ` (${item.percent}%)` : ""}
                    </span>
                    {isActive && (
                      <button
                        type="button"
                        onClick={() => handleCancelUpload(item.id)}
                        title="Cancel indexing"
                        className="rounded-md p-1 text-zinc-400 hover:bg-stone-200/70 hover:text-zinc-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isActive && (
                  <div className="h-2 w-full rounded-full bg-stone-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        item.phase === "rate_limited"
                          ? "bg-amber-500 animate-pulse"
                          : item.phase === "extracting"
                            ? "bg-sky-500"
                            : "bg-indigo-600"
                      }`}
                      style={{ width: `${Math.max(3, item.percent)}%` }}
                    />
                  </div>
                )}

                {item.detail && (
                  <p
                    className={`text-xs ${
                      item.phase === "error"
                        ? "text-rose-600"
                        : item.phase === "rate_limited"
                          ? "text-amber-700"
                          : "text-zinc-500"
                    }`}
                  >
                    {item.detail}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Documents List + Category Filter Pills */}
      <div className="rounded-2xl bg-white border border-stone-200/90 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h3 className="text-sm font-semibold text-zinc-900">
              Course PDFs ({filteredDocuments.length}
              {activeFilter !== "all" ? ` of ${documents.length}` : ""})
            </h3>
            <span className="text-xs text-zinc-400">
              Indexed with Supabase Postgres Full-Text Search
            </span>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1">
            <button
              type="button"
              onClick={() => setActiveFilter("all")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                activeFilter === "all"
                  ? "bg-zinc-900 text-white"
                  : "bg-stone-100 text-zinc-600 hover:bg-stone-200"
              }`}
            >
              <span>All</span>
              <span className="text-[11px] opacity-75 tabular-nums">
                {documents.length}
              </span>
            </button>

            {DOCUMENT_CATEGORIES.map((cat) => {
              const count = countByCategory.get(cat.value) ?? 0;
              const active = activeFilter === cat.value;
              return (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => setActiveFilter(cat.value)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-indigo-600 text-white"
                      : "bg-stone-100 text-zinc-600 hover:bg-stone-200"
                  }`}
                >
                  <CategoryIcon category={cat.value} className="w-3 h-3" />
                  <span>{cat.pluralLabel}</span>
                  <span className="text-[11px] opacity-75 tabular-nums">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {documents.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-zinc-500">
            No PDFs indexed yet. Pick a category above and drop a textbook, slides, past exam, or notes.
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-zinc-500">
            No {getCategoryMeta(activeFilter).pluralLabel.toLowerCase()} uploaded in this course yet.
          </div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {filteredDocuments.map((doc) => {
              const catMeta = getCategoryMeta(doc.category);
              return (
                <li
                  key={doc.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/70 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 mt-0.5">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-zinc-900 break-words">
                        {doc.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500 mt-0.5">
                        <span>{formatFileSize(doc.file_size)}</span>
                        {doc.page_count > 0 && (
                          <span>
                            · {doc.page_count.toLocaleString()} page
                            {doc.page_count === 1 ? "" : "s"}
                          </span>
                        )}
                        {doc.status === "ready" && !doc.is_scanned && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Indexed
                          </span>
                        )}
                        {doc.status === "ready" && doc.is_scanned && (
                          <span className="inline-flex items-center gap-1 text-indigo-700 font-medium">
                            <ScanEye className="w-3.5 h-3.5" />
                            Multimodal PDF
                          </span>
                        )}
                        {doc.status === "processing" && (
                          <span className="inline-flex items-center gap-1 text-amber-600 font-medium">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Indexing...
                          </span>
                        )}
                        {doc.status === "error" && (
                          <span
                            className="inline-flex items-center gap-1 text-rose-600 font-medium"
                            title={doc.error_message ?? "Indexing error"}
                          >
                            <AlertCircle className="w-3.5 h-3.5" />
                            {doc.error_message || "Indexing failed"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-12 sm:pl-0">
                    {/* Quick Category Selector Badge */}
                    <select
                      aria-label={`Category for ${doc.title}`}
                      value={catMeta.value}
                      disabled={updatingCategoryId === doc.id}
                      onChange={(e) =>
                        handleCategoryChange(
                          doc,
                          e.target.value as DocumentCategory
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 ${catMeta.badgeClass}`}
                    >
                      {DOCUMENT_CATEGORIES.map((c) => (
                        <option
                          key={c.value}
                          value={c.value}
                          className="bg-white text-zinc-900"
                        >
                          {c.label}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-1">
                      {doc.storage_path && (
                        <button
                          type="button"
                          onClick={() => handlePreview(doc)}
                          disabled={previewLoadingId === doc.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                        >
                          {previewLoadingId === doc.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>View</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(doc)}
                        disabled={deletingId === doc.id}
                        title="Delete PDF"
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Inline PDF Preview Modal (for previously stored PDFs) */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-5xl h-[86vh] rounded-2xl bg-white border border-stone-200 shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                <h4 className="text-sm font-semibold text-zinc-900 truncate">
                  {previewDoc.title}
                </h4>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href={previewDoc.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-indigo-600 hover:underline"
                >
                  Open in new tab
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-stone-100 hover:text-zinc-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <iframe
              src={previewDoc.url}
              title={previewDoc.title}
              className="flex-1 w-full bg-stone-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}
