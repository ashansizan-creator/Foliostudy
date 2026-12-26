"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Loader2,
  Maximize2,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import type { ConceptVisual } from "@/types/app";
import { sanitizeSvgServer } from "@/lib/visual/sanitize";

interface ConceptVisualCardProps {
  visual: ConceptVisual;
  regenerating?: boolean;
  onRegenerate?: () => void;
}

let mermaidInitialized = false;

/**
 * Fallback CSS variables for Mermaid v13 SVGs so diagrams always render crisp
 * dark text on light indigo-tinted nodes even on older mobile browsers that
 * do not support CSS relative color syntax (`color(from ...)`).
 */
const MERMAID_CONTAINER_VARS: React.CSSProperties = {
  ["--mermaid-mainBkg" as string]: "#eef2ff",
  ["--mermaid-primaryBorderColor" as string]: "#6366f1",
  ["--mermaid-nodeBorder" as string]: "#6366f1",
  ["--mermaid-nodeTextColor" as string]: "#1e1b4b",
  ["--mermaid-lineColor" as string]: "#334155",
  ["--mermaid-arrowheadColor" as string]: "#334155",
  ["--mermaid-fontSize" as string]: "14px",
};

/**
 * Sanitizes custom Gemini-generated SVGs in the browser using DOMPurify
 * while explicitly preserving <style>, <text>, <tspan>, <marker>, gradients,
 * fill/stroke attributes, and safe CSS @keyframes animations.
 */
async function sanitizeCustomSvgClient(
  rawSvg: string,
  scopeClass: string
): Promise<string | null> {
  const preCleaned = sanitizeSvgServer(rawSvg);
  if (!preCleaned) return null;

  const DOMPurify = (await import("dompurify")).default;
  const purified = DOMPurify.sanitize(preCleaned, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORCE_BODY: true,
    ADD_TAGS: [
      "style",
      "text",
      "tspan",
      "marker",
      "defs",
      "linearGradient",
      "radialGradient",
      "stop",
      "clipPath",
      "pattern",
    ],
    ADD_ATTR: [
      "viewBox",
      "preserveAspectRatio",
      "fill",
      "fill-opacity",
      "stroke",
      "stroke-width",
      "stroke-dasharray",
      "stroke-dashoffset",
      "stroke-linecap",
      "stroke-linejoin",
      "stroke-opacity",
      "opacity",
      "transform",
      "text-anchor",
      "dominant-baseline",
      "alignment-baseline",
      "font-family",
      "font-size",
      "font-weight",
      "letter-spacing",
      "marker-end",
      "marker-start",
      "marker-mid",
      "markerWidth",
      "markerHeight",
      "refX",
      "refY",
      "orient",
      "class",
      "id",
      "style",
      "cx",
      "cy",
      "r",
      "rx",
      "ry",
      "x",
      "y",
      "dx",
      "dy",
      "x1",
      "y1",
      "x2",
      "y2",
      "width",
      "height",
      "d",
      "points",
      "offset",
      "stop-color",
      "stop-opacity",
    ],
    FORBID_TAGS: [
      "script",
      "foreignObject",
      "iframe",
      "object",
      "embed",
      "form",
      "input",
    ],
    FORBID_ATTR: [
      "onerror",
      "onload",
      "onclick",
      "onmouseover",
      "onfocus",
      "onanimationstart",
    ],
  });

  if (!purified || !/<svg[\s>]/i.test(purified)) {
    return null;
  }

  // Re-sanitize inline <style> blocks and scope bare `svg` rules to this card only
  const scoped = purified.replace(
    /<style\b[^>]*>([\s\S]*?)<\/style>/gi,
    (_m, css: string) => {
      const safeCss = css
        .replace(/@import[\s\S]*?;/gi, "")
        .replace(/url\s*\(\s*(['"]?)(?!#)[^)]*\1\s*\)/gi, "none")
        .replace(/javascript\s*:/gi, "");
      const targeted = safeCss.replace(
        /(^|[}\s])svg(?=\s*[{,:])/gm,
        `$1.${scopeClass} svg`
      );
      return `<style>${targeted}</style>`;
    }
  );

  return scoped;
}

/**
 * Makes a Mermaid SVG responsive while PRESERVING its inline `style="..."`
 * attribute (Mermaid v13 defines all theme CSS variables `--_mb`, `--_nt`, `--_l`, etc. there).
 */
function makeMermaidSvgResponsive(svg: string): string {
  return svg.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    if (/\bstyle\s*=\s*"([^"]*)"/i.test(attrs)) {
      const updated = attrs.replace(
        /\bstyle\s*=\s*"([^"]*)"/i,
        (_sm, existingStyle: string) => {
          // Keep all Mermaid CSS custom properties intact; ensure responsive layout
          const cleaned = existingStyle.replace(/max-width\s*:\s*[^;]+;?/i, "");
          return `style="${cleaned};max-width:100%;height:auto;display:block;margin:0 auto;"`;
        }
      );
      return `<svg${updated}>`;
    }
    return `<svg${attrs} style="max-width:100%;height:auto;display:block;margin:0 auto;">`;
  });
}

export function ConceptVisualCard({
  visual,
  regenerating = false,
  onRegenerate,
}: ConceptVisualCardProps) {
  const rawId = useId();
  const safeUid = useMemo(
    () => `vis-${rawId.replace(/[^a-zA-Z0-9]/g, "")}`,
    [rawId]
  );

  const [collapsed, setCollapsed] = useState(false);
  const [expandedModal, setExpandedModal] = useState(false);
  const [renderedSvg, setRenderedSvg] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function renderVisual() {
      setRendering(true);
      setRenderError(null);
      setRenderedSvg(null);

      try {
        if (visual.format === "svg") {
          const clean = await sanitizeCustomSvgClient(visual.code, safeUid);
          if (cancelled) return;
          if (!clean) {
            setRenderError(
              "The generated animation couldn't be safely displayed."
            );
          } else {
            setRenderedSvg(clean);
          }
          return;
        }

        // Lazy-load Mermaid strictly when rendering a diagram.
        // Mermaid's securityLevel: "strict" sanitizes output internally, and
        // htmlLabels: false renders pure SVG <text>/<tspan> labels (no <foreignObject>).
        const mermaid = (await import("mermaid")).default;
        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "default",
            fontFamily: "Inter, Segoe UI, system-ui, sans-serif",
          });
          mermaidInitialized = true;
        }

        const renderId = `${safeUid}-${Date.now()}`;
        const { svg } = await mermaid.render(renderId, visual.code);
        if (cancelled) return;

        // Preserve Mermaid's strict SVG output & CSS variables untouched (no DOMPurify stripping)
        setRenderedSvg(makeMermaidSvgResponsive(svg));
      } catch {
        if (!cancelled) {
          const stray = document.querySelector(`[id^="d${safeUid}"]`);
          stray?.remove();
          setRenderError(
            "Diagram syntax couldn't be parsed cleanly. Tap Regenerate for a fresh visual."
          );
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }

    renderVisual();
    return () => {
      cancelled = true;
    };
  }, [visual.code, visual.format, safeUid]);

  const isAnimatedSvg = visual.format === "svg";
  const containerStyle = isAnimatedSvg ? undefined : MERMAID_CONTAINER_VARS;

  return (
    <>
      <div className="mt-3.5 rounded-2xl bg-white border border-indigo-200/80 shadow-2xs overflow-hidden">
        {/* Card Header */}
        <div className="px-3.5 py-2.5 bg-indigo-50/50 border-b border-indigo-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                isAnimatedSvg
                  ? "bg-violet-100 text-violet-800"
                  : "bg-indigo-100 text-indigo-800"
              }`}
            >
              {isAnimatedSvg ? (
                <Sparkles className="w-3 h-3" />
              ) : (
                <GitBranch className="w-3 h-3" />
              )}
              <span>{isAnimatedSvg ? "Animated Visual" : "Diagram"}</span>
            </span>
            <h4 className="text-xs font-semibold text-zinc-900 truncate">
              {visual.title}
            </h4>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {renderedSvg && !collapsed && (
              <button
                type="button"
                onClick={() => setExpandedModal(true)}
                title="Expand full screen"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-white hover:text-indigo-700 transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
            {onRegenerate && (
              <button
                type="button"
                disabled={regenerating}
                onClick={onRegenerate}
                title="Regenerate visual"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-white hover:text-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${regenerating ? "animate-spin" : ""}`}
                />
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? "Show visual" : "Collapse visual"}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-white hover:text-zinc-900 transition-colors cursor-pointer"
            >
              {collapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Body */}
        {!collapsed && (
          <div className="p-3 sm:p-4 space-y-3 bg-white">
            {rendering || regenerating ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-zinc-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>
                  {regenerating
                    ? "Generating a fresh visual..."
                    : "Rendering visual..."}
                </span>
              </div>
            ) : renderError ? (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-900">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{renderError}</span>
                </div>
                {onRegenerate && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    className="inline-flex items-center gap-1 self-start sm:self-center shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Regenerate</span>
                  </button>
                )}
              </div>
            ) : renderedSvg ? (
              <div
                style={containerStyle}
                onClick={() => setExpandedModal(true)}
                title="Tap to expand"
                className={`${safeUid} w-full overflow-x-auto rounded-xl bg-white border border-stone-200/80 p-3 text-zinc-900 cursor-zoom-in`}
                dangerouslySetInnerHTML={{ __html: renderedSvg }}
              />
            ) : null}

            {visual.caption && (
              <p className="text-xs text-zinc-600 leading-relaxed">
                {visual.caption}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Tap-to-Expand Full-Screen Lightbox Modal */}
      {expandedModal && renderedSvg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 backdrop-blur-[2px] p-3 sm:p-6"
          onClick={() => setExpandedModal(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90dvh] rounded-2xl bg-white border border-stone-200 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-stone-200">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${
                    isAnimatedSvg
                      ? "bg-violet-100 text-violet-800"
                      : "bg-indigo-100 text-indigo-800"
                  }`}
                >
                  {isAnimatedSvg ? "Animated Visual" : "Diagram"}
                </span>
                <h4 className="text-sm font-semibold text-zinc-900 truncate">
                  {visual.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setExpandedModal(false)}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-stone-100 hover:text-zinc-900 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 sm:p-6 bg-white">
              <div
                style={containerStyle}
                className={`${safeUid} min-w-[300px] w-full flex items-center justify-center text-zinc-900`}
                dangerouslySetInnerHTML={{ __html: renderedSvg }}
              />
            </div>

            {visual.caption && (
              <div className="px-4 sm:px-5 py-3 border-t border-stone-200 bg-stone-50 text-xs sm:text-sm text-zinc-600 leading-relaxed">
                {visual.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
