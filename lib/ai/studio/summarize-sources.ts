import { generateLLMText, type ImagePart } from "../llm";
import type { PageChunk } from "@/lib/documents/extract";
import { withConcurrency } from "./utils";

/**
 * Summarize a single PDF chunk (a group of page images) into dense prose.
 * Mirrors the pass-1 strategy from the legacy course generator.
 */
async function summarizeChunk(chunk: PageChunk): Promise<string> {
  const start = chunk.chunkIndex * chunk.pages.length + 1;
  const end = start + chunk.pages.length - 1;
  console.log(
    `[studio:sources] summarizing chunk ${chunk.chunkIndex + 1}/${chunk.totalChunks} (pages ${start}–${end})`,
  );

  const images: ImagePart[] = chunk.pages.map((dataUrl) => {
    const [header, data] = dataUrl.split(",");
    const mimeType = header.replace("data:", "").replace(";base64", "") as
      | "image/png"
      | "image/jpeg";
    return { mimeType, data };
  });

  return generateLLMText({
    system:
      "You are a senior academic content analyst. Extractions are used to generate full courses, so completeness and precision are critical.",
    prompt: `Extract ALL teachable content from pages ${start}–${end}. For each page capture: main topic, exact definitions, key concepts and relationships, facts/statistics with units, worked examples, descriptions of any diagrams/charts, learning objectives, and any formulas/algorithms in original notation. Output dense prose grouped by topic using ## headings. Do not generalize — preserve every concrete point.`,
    images,
  });
}

async function collapseFile(
  fileIndex: number,
  totalFiles: number,
  chunkSummaries: string[],
): Promise<string> {
  console.log(
    `[studio:sources] collapsing ${chunkSummaries.length} chunks for file ${fileIndex + 1}/${totalFiles}`,
  );
  const combined = chunkSummaries
    .map((s, i) => `=== CHUNK ${i + 1} OF ${chunkSummaries.length} ===\n${s}`)
    .join("\n\n");

  const text = await generateLLMText({
    system:
      "You synthesize section-level summaries into a single comprehensive document summary that preserves all topics, definitions, formulas, and examples.",
    prompt: `Synthesize the following chunk summaries of document ${fileIndex + 1} of ${totalFiles} into one comprehensive summary. Preserve every topic, definition, formula, and example. Use ## headings per major topic.\n\n${combined}`,
  });
  return text || combined;
}

export interface SourceMaterial {
  /** Pre-chunked PDFs (one PageChunk[] per file). */
  filePdfs?: PageChunk[][];
  /** Plain text from non-PDF files or topic prompts. */
  text?: string;
}

/**
 * Produce grounding strings the studio agents can consume.
 */
export async function summarizeSources(
  material: SourceMaterial,
): Promise<string[]> {
  const summaries: string[] = [];

  if (material.filePdfs?.length) {
    console.log(
      `[studio:sources] processing ${material.filePdfs.length} PDF files`,
    );
    const perFile = await Promise.all(
      material.filePdfs.map(async (chunks, fileIdx) => {
        const chunkSummaries = await withConcurrency(
          chunks.map((chunk) => () => summarizeChunk(chunk)),
          5,
        );
        return collapseFile(fileIdx, material.filePdfs!.length, chunkSummaries);
      }),
    );
    summaries.push(...perFile);
  }

  if (material.text?.trim()) {
    summaries.push(material.text);
  }

  return summaries;
}
