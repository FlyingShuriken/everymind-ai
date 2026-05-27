/**
 * Magic-byte validation for uploaded files.
 *
 * The browser-supplied MIME type is trivially spoofable, so we additionally
 * verify the first bytes of the file match a known signature.
 */

export type ValidatedFileType = "pdf" | "docx";

// %PDF
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46];
// PK\x03\x04 — ZIP container (DOCX is a zipped OOXML package)
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

function matches(bytes: Uint8Array, magic: number[]): boolean {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

export async function validateUploadedFile(
  file: File,
  allowed: ValidatedFileType[],
): Promise<{ ok: true; type: ValidatedFileType } | { ok: false; reason: string }> {
  const header = await file.slice(0, 4).arrayBuffer();
  if (header.byteLength < 4) {
    return { ok: false, reason: "file too small" };
  }
  const bytes = new Uint8Array(header);

  let detected: ValidatedFileType | null = null;
  if (matches(bytes, PDF_MAGIC)) {
    detected = "pdf";
  } else if (matches(bytes, ZIP_MAGIC)) {
    // ZIP container — could be DOCX, XLSX, PPTX, plain ZIP, etc. We only
    // accept it as DOCX when DOCX is in the allowlist and the declared MIME
    // type matches; the route layer enforces that.
    detected = "docx";
  }

  if (!detected) {
    return { ok: false, reason: "unrecognized file format" };
  }

  if (!allowed.includes(detected)) {
    return { ok: false, reason: `file type "${detected}" is not allowed` };
  }

  return { ok: true, type: detected };
}
