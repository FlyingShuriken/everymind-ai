export const FILE_UPLOAD_LIMITS = {
  maxSizeBytes: 25 * 1024 * 1024,
  allowedExtensions: [".pdf", ".docx"] as const,
  allowedMimeTypes: [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ] as const,
} as const;

export type FileValidationResult =
  | { ok: true; files: File[] }
  | { ok: false; reason: string };

/**
 * Validate a FileList (or File[]) against the EveryMind upload limits.
 * Deduplicates by filename. Returns the accepted files OR a user-facing reason.
 */
export function validateUploadFiles(
  input: FileList | File[] | null,
  existing: File[] = [],
): FileValidationResult {
  if (!input) return { ok: true, files: [] };
  const arr = Array.from(input);
  if (arr.length === 0) return { ok: true, files: [] };

  const valid = arr.filter((f) =>
    FILE_UPLOAD_LIMITS.allowedMimeTypes.includes(f.type as never),
  );
  if (valid.length === 0)
    return { ok: false, reason: "Only PDF and DOCX files are supported" };

  const tooLarge = valid.find((f) => f.size > FILE_UPLOAD_LIMITS.maxSizeBytes);
  if (tooLarge)
    return {
      ok: false,
      reason: `"${tooLarge.name}" exceeds 25MB limit`,
    };

  const existingNames = new Set(existing.map((f) => f.name));
  const deduped = valid.filter((f) => !existingNames.has(f.name));
  return { ok: true, files: deduped };
}
