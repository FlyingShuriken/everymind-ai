import { bucket } from "@/lib/firebase-admin";

interface PutResult {
  url: string;
}

export async function storagePut(
  pathname: string,
  data: File | Buffer,
  options: { contentType: string },
): Promise<PutResult> {
  const file = bucket.file(pathname);
  const buffer = data instanceof File ? Buffer.from(await data.arrayBuffer()) : data;
  await file.save(buffer, { metadata: { contentType: options.contentType }, resumable: false });
  await file.makePublic();
  return { url: file.publicUrl() };
}

export async function storageGet(url: string): Promise<Buffer> {
  // Only allow fetching from our own Firebase Storage bucket
  const allowedHosts = [
    `storage.googleapis.com`,
    `firebasestorage.app`,
  ];
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid storage URL: ${url}`);
  }
  const isAllowed = allowedHosts.some(
    (h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`)
  );
  if (!isAllowed) {
    throw new Error(`Untrusted storage host: ${parsed.hostname}`);
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Storage fetch failed: ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}
