export interface PageText {
  pageNumber: number;
  text: string;
}

export interface TextChunk {
  pageNumber: number;
  chunkIndex: number;
  content: string;
}

export function chunkPdfPages(
  pages: PageText[],
  options?: { maxChunkSize?: number; overlap?: number }
): TextChunk[] {
  const maxChunkSize = options?.maxChunkSize ?? 1400;
  const overlap = options?.overlap ?? 180;
  const chunks: TextChunk[] = [];
  let globalIndex = 0;

  for (const page of pages) {
    const cleaned = page.text
      .replace(/\u0000/g, "")
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (!cleaned) continue;

    if (cleaned.length <= maxChunkSize) {
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndex: globalIndex++,
        content: cleaned,
      });
      continue;
    }

    let start = 0;
    while (start < cleaned.length) {
      let end = Math.min(start + maxChunkSize, cleaned.length);

      if (end < cleaned.length) {
        const window = cleaned.slice(start, end);
        const lastParagraph = window.lastIndexOf("\n\n");
        const lastSentence = Math.max(
          window.lastIndexOf(". "),
          window.lastIndexOf("? "),
          window.lastIndexOf("! ")
        );
        if (lastParagraph > maxChunkSize * 0.55) {
          end = start + lastParagraph + 2;
        } else if (lastSentence > maxChunkSize * 0.55) {
          end = start + lastSentence + 2;
        }
      }

      const slice = cleaned.slice(start, end).trim();
      if (slice.length > 20) {
        chunks.push({
          pageNumber: page.pageNumber,
          chunkIndex: globalIndex++,
          content: slice,
        });
      }

      if (end >= cleaned.length) break;
      start = Math.max(start + 1, end - overlap);
    }
  }

  return chunks;
}

/**
 * Packs chunks into batches guaranteed to stay under both maxChunks
 * and maxBytes (serialized JSON UTF-8 size) so every API request stays
 * well under 1 MB and Vercel's 4.5 MB serverless limit.
 */
export function batchChunksBySize(
  chunks: TextChunk[],
  options?: { maxChunks?: number; maxBytes?: number }
): TextChunk[][] {
  const maxChunks = options?.maxChunks ?? 30;
  const maxBytes = options?.maxBytes ?? 512_000; // 512 KB ceiling (< 1 MB)
  const encoder = new TextEncoder();

  const batches: TextChunk[][] = [];
  let current: TextChunk[] = [];
  let currentBytes = 64; // JSON envelope overhead

  for (const chunk of chunks) {
    const itemBytes = encoder.encode(JSON.stringify(chunk)).length + 2;
    if (
      current.length > 0 &&
      (current.length >= maxChunks || currentBytes + itemBytes > maxBytes)
    ) {
      batches.push(current);
      current = [];
      currentBytes = 64;
    }
    current.push(chunk);
    currentBytes += itemBytes;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}
