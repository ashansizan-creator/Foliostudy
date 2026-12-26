"use client";

import type { PageText } from "./chunk";

export interface ClientExtractProgress {
  currentPage: number;
  totalPages: number;
}

export interface ClientExtractResult {
  totalPages: number;
  pages: PageText[];
  totalCharacters: number;
}

const RANGE_THRESHOLD_BYTES = 16 * 1024 * 1024; // Use File.slice range transport above 16 MB
const INITIAL_RANGE_BYTES = 256 * 1024; // 256 KB
const RANGE_CHUNK_SIZE = 512 * 1024; // 512 KB per slice read

export async function extractPdfPagesInBrowser(
  file: File,
  options?: {
    onProgress?: (progress: ClientExtractProgress) => void;
    signal?: AbortSignal;
  }
): Promise<ClientExtractResult> {
  if (typeof window === "undefined") {
    throw new Error("Client PDF extraction can only run in the browser.");
  }

  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  if (options?.signal?.aborted) {
    throw new DOMException("Extraction cancelled", "AbortError");
  }

  let loadingTask: ReturnType<typeof pdfjsLib.getDocument>;

  if (file.size > RANGE_THRESHOLD_BYTES) {
    // Memory-safe range reader for large textbooks (up to 500 MB)
    const initialBuf = await file
      .slice(0, Math.min(file.size, INITIAL_RANGE_BYTES))
      .arrayBuffer();

    class FileRangeTransport extends pdfjsLib.PDFDataRangeTransport {
      private sourceFile: File;
      private isAborted = false;

      constructor(sourceFile: File, initialData: Uint8Array) {
        super(sourceFile.size, initialData);
        this.sourceFile = sourceFile;
      }

      override requestDataRange(begin: number, end: number): void {
        if (this.isAborted) return;
        this.sourceFile
          .slice(begin, end)
          .arrayBuffer()
          .then((buf) => {
            if (!this.isAborted) {
              this.onDataRange(begin, new Uint8Array(buf));
            }
          })
          .catch(() => {
            if (!this.isAborted) {
              this.onDataRange(begin, null);
            }
          });
      }

      override abort(): void {
        this.isAborted = true;
      }
    }

    const transport = new FileRangeTransport(file, new Uint8Array(initialBuf));
    loadingTask = pdfjsLib.getDocument({
      range: transport,
      rangeChunkSize: RANGE_CHUNK_SIZE,
      disableAutoFetch: true,
      disableStream: true,
      useSystemFonts: true,
    });
  } else {
    const buffer = await file.arrayBuffer();
    loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
    });
  }

  const onAbort = () => {
    loadingTask.destroy().catch(() => {});
  };
  options?.signal?.addEventListener("abort", onAbort, { once: true });

  const pdf = await loadingTask.promise;

  try {
    const totalPages = pdf.numPages;
    const pages: PageText[] = [];
    let totalCharacters = 0;

    options?.onProgress?.({ currentPage: 0, totalPages });

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      if (options?.signal?.aborted) {
        throw new DOMException("Extraction cancelled", "AbortError");
      }

      const page = await pdf.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        const parts: string[] = [];

        for (const item of textContent.items) {
          if ("str" in item && typeof item.str === "string") {
            parts.push(item.str);
            parts.push(item.hasEOL ? "\n" : " ");
          }
        }

        const pageText = parts
          .join("")
          .replace(/\u0000/g, "")
          .replace(/[ \t]+\n/g, "\n")
          .replace(/[ \t]{2,}/g, " ")
          .replace(/\n{3,}/g, "\n\n")
          .trim();

        totalCharacters += pageText.length;
        if (pageText.length > 0) {
          pages.push({ pageNumber: pageNum, text: pageText });
        }
      } finally {
        // Release per-page buffers to keep memory low on 1,000+ page textbooks
        page.cleanup();
      }

      options?.onProgress?.({ currentPage: pageNum, totalPages });

      // Yield briefly every 5 pages so progress bar repaints smoothly
      if (pageNum % 5 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    return { totalPages, pages, totalCharacters };
  } finally {
    options?.signal?.removeEventListener("abort", onAbort);
    await pdf.cleanup().catch(() => {});
    await loadingTask.destroy().catch(() => {});
  }
}
