"use client";

import { useState } from "react";
import {
  ArrowLeft,
  BookOpenCheck,
  Check,
  Copy,
  FileText,
  Loader2,
  Sigma,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { CourseDocument, StudyMaterialRow } from "@/types/database";
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type StudyMaterialType,
} from "@/types/app";
import { safeFetchJson } from "@/lib/http";
import { StudyMarkdown } from "@/components/ui/StudyMarkdown";

interface CourseStudyHubPanelProps {
  courseId: string;
  documents: CourseDocument[];
  initialMaterials: StudyMaterialRow[];
}

export function CourseStudyHubPanel({
  courseId,
  documents,
  initialMaterials,
}: CourseStudyHubPanelProps) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const [materials, setMaterials] =
    useState<StudyMaterialRow[]>(initialMaterials);

  // Generator controls
  const [type, setType] = useState<StudyMaterialType>("summary");
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | DocumentCategory
  >("all");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [focusTopic, setFocusTopic] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Library & Reader state
  const [listFilter, setListFilter] = useState<"all" | StudyMaterialType>(
    "all"
  );
  const [activeMaterial, setActiveMaterial] =
    useState<StudyMaterialRow | null>(null);
  const [copied, setCopied] = useState(false);

  const visibleMaterials =
    listFilter === "all"
      ? materials
      : materials.filter((m) => m.type === listFilter);

  function toggleDoc(id: string) {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGenerating(true);

    try {
      const data = await safeFetchJson<{ material: StudyMaterialRow }>(
        `/api/courses/${courseId}/study-hub`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type,
            categoryFilter,
            documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
            focusTopic: focusTopic.trim() || undefined,
          }),
        }
      );

      const created = data.material;
      setMaterials((prev) => [created, ...prev]);
      setActiveMaterial(created);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate study guide"
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleDelete(id: string) {
    const ok = window.confirm("Delete this saved study guide?");
    if (!ok) return;

    try {
      await safeFetchJson(`/api/courses/${courseId}/study-hub?id=${id}`, {
        method: "DELETE",
      });
      setMaterials((prev) => prev.filter((m) => m.id !== id));
      if (activeMaterial?.id === id) {
        setActiveMaterial(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete item");
    }
  }

  async function handleCopy(content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in non-HTTPS contexts
    }
  }

  // ---- FULL-WIDTH MOBILE-FRIENDLY READER VIEW ----
  if (activeMaterial) {
    const isFormula = activeMaterial.type === "formula_sheet";
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setActiveMaterial(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Study Hub</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy(activeMaterial.content)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Markdown</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleDelete(activeMaterial.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        <article className="rounded-2xl bg-white border border-stone-200/90 p-4 sm:p-7 space-y-5">
          <header className="pb-4 border-b border-stone-100 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isFormula
                    ? "bg-violet-50 border border-violet-200 text-violet-700"
                    : "bg-indigo-50 border border-indigo-200 text-indigo-700"
                }`}
              >
                {isFormula ? (
                  <Sigma className="w-3 h-3" />
                ) : (
                  <BookOpenCheck className="w-3 h-3" />
                )}
                <span>
                  {isFormula ? "Formula & Derivation Sheet" : "Concept Summary"}
                </span>
              </span>
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600">
                {activeMaterial.source_scope}
              </span>
              {activeMaterial.topic && (
                <span className="rounded-full bg-amber-50 border border-amber-200/80 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                  Topic: {activeMaterial.topic}
                </span>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 break-words">
              {activeMaterial.title}
            </h2>
          </header>

          <StudyMarkdown content={activeMaterial.content} />
        </article>
      </div>
    );
  }

  // ---- GENERATOR + SAVED LIBRARY VIEW ----
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Study Guide Builder */}
      <form
        onSubmit={handleGenerate}
        className="lg:col-span-5 rounded-2xl bg-white border border-stone-200/90 p-4 sm:p-5 space-y-5 h-fit"
      >
        <div>
          <div className="flex items-center gap-2 text-indigo-600 mb-1">
            <Sparkles className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Study Hub Generator
            </span>
          </div>
          <h3 className="text-base font-bold text-zinc-900">
            Summaries &amp; Formula Sheets
          </h3>
          <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
            Distill chapters into crisp exam summaries or KaTeX formula sheets saved permanently in this course.
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* Output Type Picker */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
            Study Guide Type
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setType("summary")}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                type === "summary"
                  ? "bg-indigo-50 border-indigo-500 ring-1 ring-indigo-500"
                  : "bg-white border-stone-200 hover:bg-stone-50"
              }`}
            >
              <div className="flex items-center gap-1.5 text-indigo-700 mb-1">
                <BookOpenCheck className="w-4 h-4" />
                <span className="text-xs font-bold text-zinc-900">
                  Concept Summary
                </span>
              </div>
              <span className="block text-[11px] text-zinc-500 leading-snug">
                Core ideas, definitions &amp; page citations
              </span>
            </button>

            <button
              type="button"
              onClick={() => setType("formula_sheet")}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                type === "formula_sheet"
                  ? "bg-violet-50 border-violet-500 ring-1 ring-violet-500"
                  : "bg-white border-stone-200 hover:bg-stone-50"
              }`}
            >
              <div className="flex items-center gap-1.5 text-violet-700 mb-1">
                <Sigma className="w-4 h-4" />
                <span className="text-xs font-bold text-zinc-900">
                  Formula Sheet
                </span>
              </div>
              <span className="block text-[11px] text-zinc-500 leading-snug">
                LaTeX equations, variables &amp; derivations
              </span>
            </button>
          </div>
        </div>

        {/* Scope: Category or Specific PDFs */}
        <div className="space-y-2.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Source Scope
          </label>
          {readyDocs.length === 0 ? (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
              Upload and index at least one PDF in the PDFs tab first.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDocIds([]);
                    setCategoryFilter("all");
                  }}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    selectedDocIds.length === 0 && categoryFilter === "all"
                      ? "bg-indigo-600 text-white"
                      : "bg-stone-100 text-zinc-600 hover:bg-stone-200"
                  }`}
                >
                  All PDFs
                </button>
                {DOCUMENT_CATEGORIES.map((cat) => {
                  const active =
                    selectedDocIds.length === 0 && categoryFilter === cat.value;
                  return (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => {
                        setSelectedDocIds([]);
                        setCategoryFilter(cat.value);
                      }}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium cursor-pointer ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "bg-stone-100 text-zinc-600 hover:bg-stone-200"
                      }`}
                    >
                      {cat.pluralLabel}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {readyDocs.map((doc) => {
                  const active = selectedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDoc(doc.id)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium max-w-[190px] cursor-pointer ${
                        active
                          ? "bg-indigo-100 text-indigo-800 border border-indigo-300"
                          : "bg-stone-50 border border-stone-200 text-zinc-600 hover:bg-stone-100"
                      }`}
                    >
                      <FileText className="w-3 h-3 shrink-0" />
                      <span className="truncate">{doc.title}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Topic Input */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
            Chapter or Topic{" "}
            <span className="text-zinc-400 normal-case">(optional)</span>
          </label>
          <input
            type="text"
            value={focusTopic}
            onChange={(e) => setFocusTopic(e.target.value)}
            placeholder="e.g., Laplace Transform, Thermodynamics Ch. 3"
            className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <button
          type="submit"
          disabled={generating || readyDocs.length === 0}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {generating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>
                {type === "formula_sheet"
                  ? "Building Formula Sheet..."
                  : "Generating Summary..."}
              </span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>
                {type === "formula_sheet"
                  ? "Generate Formula Sheet"
                  : "Generate Concept Summary"}
              </span>
            </>
          )}
        </button>
      </form>

      {/* Right: Saved Study Hub Library */}
      <div className="lg:col-span-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h3 className="text-sm font-semibold text-zinc-900">
            Saved Study Guides ({visibleMaterials.length})
          </h3>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "summary", label: "Summaries" },
                { id: "formula_sheet", label: "Formula Sheets" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setListFilter(tab.id)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  listFilter === tab.id
                    ? "bg-zinc-900 text-white"
                    : "bg-stone-100 text-zinc-600 hover:bg-stone-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {visibleMaterials.length === 0 ? (
          <div className="rounded-2xl bg-white border border-dashed border-stone-300 p-10 text-center">
            <BookOpenCheck className="w-8 h-8 text-zinc-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-zinc-700">
              No saved study guides yet
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Generate a Concept Summary or Formula &amp; Derivation Sheet to save it here for instant exam revision.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleMaterials.map((item) => {
              const isFormula = item.type === "formula_sheet";
              return (
                <div
                  key={item.id}
                  onClick={() => setActiveMaterial(item)}
                  className="rounded-2xl bg-white border border-stone-200/90 hover:border-indigo-300 hover:shadow-xs p-4 transition-all cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isFormula
                              ? "bg-violet-50 border border-violet-200 text-violet-700"
                              : "bg-indigo-50 border border-indigo-200 text-indigo-700"
                          }`}
                        >
                          {isFormula ? (
                            <Sigma className="w-3 h-3" />
                          ) : (
                            <BookOpenCheck className="w-3 h-3" />
                          )}
                          <span>
                            {isFormula ? "Formula Sheet" : "Concept Summary"}
                          </span>
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {item.source_scope}
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-zinc-900 break-words">
                        {item.title}
                      </h4>
                      {item.topic && (
                        <p className="text-xs text-zinc-500">
                          Focus: {item.topic}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(item.id);
                      }}
                      title="Delete guide"
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
