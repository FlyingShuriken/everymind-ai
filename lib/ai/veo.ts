import { randomUUID } from "crypto";
import { genai, VEO_MODEL } from "./vertex";
import { storagePut } from "@/lib/storage";

// Veo 3.1 Fast supports 4, 6, or 8 seconds for text-to-video
const MAX_DURATION_SECONDS = 8;

export async function generateSectionVideo(
  sectionTitle: string,
  sectionSummary: string,
  courseTitle: string,
  _sectionIndex: number,
): Promise<string> {
  const prompt = `Create a short ${MAX_DURATION_SECONDS}-second educational explainer video for a course section titled "${sectionTitle}" from the course "${courseTitle}".
The video should visually illustrate: ${sectionSummary.slice(0, 300)}.
Style: clear, professional educational animation. No talking head. Show concepts visually with icon or graphic labels, the video should not include any text. High contrast, accessible design.`;

  // Start video generation (long-running operation)
  let operation = await genai.models.generateVideos({
    model: VEO_MODEL,
    prompt,
    config: {
      durationSeconds: MAX_DURATION_SECONDS,
      aspectRatio: "16:9",
    },
  });

  // Poll until complete via operations.getVideosOperation (up to ~7.5 minutes
  // with backoff). Transient network errors (ETIMEDOUT, fetch failed) are
  // common on long polls and should NOT abort the whole video — just retry
  // on the next tick. Only a sustained streak of failures is fatal.
  let delay = 5000;
  let consecutiveFailures = 0;
  const MAX_CONSECUTIVE_FAILURES = 5;

  for (let attempt = 0; attempt < 30; attempt++) {
    if (operation.done) break;
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay * 1.5, 30000); // exponential backoff, cap at 30s
    try {
      operation = await genai.operations.getVideosOperation({ operation });
      consecutiveFailures = 0;
    } catch (err) {
      consecutiveFailures += 1;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[veo] operation poll transient error (${consecutiveFailures}/${MAX_CONSECUTIVE_FAILURES}): ${msg}`,
      );
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        throw new Error(
          `Video generation polling failed: ${msg} (after ${consecutiveFailures} consecutive errors)`,
        );
      }
      // Otherwise: swallow and keep polling on the next tick.
    }
  }

  if (!operation.done) {
    throw new Error("Video generation timed out");
  }

  const videoBytes =
    operation.response?.generatedVideos?.[0]?.video?.videoBytes;
  if (!videoBytes) {
    throw new Error("No video data returned from Veo");
  }

  const buffer = Buffer.from(videoBytes, "base64");
  if (buffer.length === 0) {
    throw new Error("Video data is empty");
  }
  const filename = `video/${randomUUID()}.mp4`;

  const stored = await storagePut(filename, buffer, {
    contentType: "video/mp4",
  });
  return stored.url;
}
