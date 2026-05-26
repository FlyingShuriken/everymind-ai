import { genai, GEMINI_MODEL } from "./vertex";
import { parseAIJson } from "./parse-json";

/**
 * Generate a WebVTT captions string from narration text.
 *
 * Strategy:
 * 1. Ask Gemini to split the narration into short cue lines (~3s each).
 * 2. Distribute the total duration linearly across the cues.
 * 3. Emit a valid WebVTT document.
 */
export async function generateCaptions(
  narrationText: string,
  durationSec: number,
): Promise<string> {
  const trimmed = narrationText.trim();
  if (!trimmed) return "WEBVTT\n\n";

  const response = await genai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Split the following narration into short caption cues (~3 seconds of speech each, max ~12 words per cue). Preserve meaning and sentence flow; never invent new content.

NARRATION:
${trimmed}

Output JSON:
{ "cues": ["cue 1 text", "cue 2 text", ...] }`,
          },
        ],
      },
    ],
    config: {
      systemInstruction:
        "You split narration text into short readable caption cues. Respond with ONLY valid JSON.",
      responseMimeType: "application/json",
    },
  });

  const { cues } = parseAIJson<{ cues: string[] }>(response.text!);
  const safeCues = (cues ?? []).map((c) => c.trim()).filter(Boolean);
  if (safeCues.length === 0) {
    return `WEBVTT\n\n00:00:00.000 --> ${formatTimestamp(Math.max(durationSec, 1))}\n${trimmed.slice(0, 120)}\n`;
  }

  const total = Math.max(durationSec, safeCues.length);
  const per = total / safeCues.length;

  let out = "WEBVTT\n\n";
  for (let i = 0; i < safeCues.length; i++) {
    const start = i * per;
    const end = (i + 1) * per;
    out += `${i + 1}\n${formatTimestamp(start)} --> ${formatTimestamp(end)}\n${safeCues[i]}\n\n`;
  }
  return out;
}

function formatTimestamp(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  const millis = ms % 1000;
  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(millis, 3)}`;
}

function pad(n: number, width: number): string {
  return n.toString().padStart(width, "0");
}
