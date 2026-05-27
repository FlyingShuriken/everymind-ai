import { extractContent, extractPageChunks } from "@/lib/documents/extract";
import { storageGet } from "@/lib/storage";
import { summarizeSources } from "./summarize-sources";
import type { LearnerProfile } from "./types";
import type { Course } from "@/lib/db/courses";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PDF_MIME = "application/pdf";

type SourceMaterial = { type: string; url?: string; text?: string };

/**
 * Load + extract + summarize the source materials attached to a course.
 * Shared between the initial generate route and per-section retry endpoint.
 * Throws if no content can be extracted.
 */
export async function loadSourceSummaries(course: Course): Promise<string[]> {
  const sources = JSON.parse(course.sourceMaterials as string) as SourceMaterial[];

  const fileSources = sources.filter((s) => s.type === "file" && s.url);
  const textSources = sources.filter((s) => s.type === "topic");

  const fileInputs = await Promise.all(
    fileSources.map(async (source) => {
      const buffer = await storageGet(source.url!);
      const mimeType = source.url!.endsWith(".docx") ? DOCX_MIME : PDF_MIME;
      if (mimeType === PDF_MIME) {
        return {
          type: "pdf" as const,
          chunks: await extractPageChunks(buffer),
        };
      }
      const extracted = await extractContent(buffer, mimeType);
      return { type: "text" as const, text: extracted.text ?? "" };
    }),
  );

  const filePdfs = fileInputs
    .filter((f) => f.type === "pdf")
    .map((f) => f.chunks!);

  const textParts = [
    ...textSources.map((s) => s.text ?? ""),
    ...fileInputs.filter((f) => f.type === "text").map((f) => f.text!),
  ].filter(Boolean);

  if (!textParts.length && !filePdfs.length) {
    throw new Error("No content could be extracted from source materials");
  }

  return summarizeSources({
    filePdfs: filePdfs.length ? filePdfs : undefined,
    text: textParts.length ? textParts.join("\n\n") : undefined,
  });
}

/**
 * Resolve the learner profile for a course — prefers an attached student
 * profile (teacher flow), falls back to a sensible default.
 */
export function buildLearnerProfile(studentProfile: {
  disabilities: string[];
  preferences: string[];
  accessibilityNeeds: {
    fontSize: string;
    highContrast: boolean;
    reducedMotion: boolean;
    screenReaderOptimized: boolean;
  };
} | null): LearnerProfile {
  if (studentProfile) {
    return {
      disabilities: studentProfile.disabilities,
      preferences: studentProfile.preferences,
      accessibilityNeeds: studentProfile.accessibilityNeeds,
    };
  }
  return {
    disabilities: [],
    preferences: [],
    accessibilityNeeds: {
      fontSize: "default",
      highContrast: false,
      reducedMotion: false,
      screenReaderOptimized: false,
    },
  };
}
