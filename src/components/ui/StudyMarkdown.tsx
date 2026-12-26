"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { normalizeMathMarkdown } from "@/lib/markdown/normalize-math";

/**
 * Converts verbose inline citations like `[Some Long Textbook Title, p. 12]`
 * or `[Source 1: "Title", pp. 12-14]` into compact Markdown citation tokens
 * rendered as clean pill badges (`p. 12`) while preserving code blocks and real links.
 */
export function formatInlineCitations(markdown: string): string {
  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((segment, index) => {
      if (index % 2 === 1) return segment;
      return segment.replace(
        /\[([^\]\n]{1,180}?),\s*(?:p\.|pp\.|page|pages)\s*(\d+(?:\s*[-–]\s*\d+)?)\](?!\()/gi,
        (_match, rawDoc: string, pageRange: string) => {
          const cleanDoc = rawDoc
            .replace(/^Source\s+\d+\s*:\s*/i, "")
            .replace(/^["']|["']$/g, "")
            .trim();
          const label =
            pageRange.includes("-") || pageRange.includes("–")
              ? `pp. ${pageRange.replace(/\s+/g, "")}`
              : `p. ${pageRange}`;
          return `[${label}](#cite|${encodeURIComponent(cleanDoc)}|${encodeURIComponent(label)})`;
        }
      );
    })
    .join("");
}

interface StudyMarkdownProps {
  content: string;
  className?: string;
  onCitationClick?: (docTitle: string, pageLabel: string) => void;
}

export function StudyMarkdown({
  content,
  className = "",
  onCitationClick,
}: StudyMarkdownProps) {
  const prepared = formatInlineCitations(normalizeMathMarkdown(content));

  return (
    <div className={`study-prose ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
        components={{
          a: ({ href, children, ...props }) => {
            if (href?.startsWith("#cite|")) {
              const [, encodedDoc, encodedPage] = href.split("|");
              const docTitle = decodeURIComponent(encodedDoc || "Course PDF");
              const pageLabel = decodeURIComponent(encodedPage || "");
              return (
                <button
                  type="button"
                  title={`${docTitle}${pageLabel ? ` (${pageLabel})` : ""}`}
                  onClick={() => onCitationClick?.(docTitle, pageLabel)}
                  className="inline-flex items-center align-baseline mx-0.5 rounded-full bg-indigo-100/90 hover:bg-indigo-200/80 border border-indigo-200/80 px-2 py-0.5 text-[11px] font-semibold leading-none text-indigo-700 transition-colors cursor-pointer"
                >
                  {children}
                </button>
              );
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="text-indigo-600 underline underline-offset-2 hover:text-indigo-700"
                {...props}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {prepared}
      </ReactMarkdown>
    </div>
  );
}
