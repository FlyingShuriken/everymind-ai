import { genai, GEMINI_MODEL } from "./vertex";
import { parseAIJson } from "./parse-json";

export interface QuizQuestion {
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export interface Quiz {
  questions: QuizQuestion[];
}

export interface StudentProfileInput {
  disabilities: string[];
  preferences: string[];
}

function buildQuizInstructions(profile: StudentProfileInput): string {
  const disabilityMap: Record<string, string> = {
    adhd: "Use short, focused questions (one concept per question, under 20 words). Avoid multi-part questions.",
    dyslexia: "Use simple sentence structures. Keep question text brief and clear.",
    deaf: "Do not ask about audio content. Focus on text and visual concepts.",
    "hard-of-hearing": "Do not ask about audio. Focus on text and visual concepts.",
    blind: "Do not ask about diagrams or visual descriptions. Focus on conceptual understanding.",
    "low-vision": "Do not reference visual-only information. Focus on concepts and text.",
    autism: "Be literal and explicit. Avoid idioms, metaphors, or figurative language in question text.",
    "autism-spectrum": "Be literal and explicit. Avoid idioms, metaphors, or figurative language.",
    cognitive: "Use simple vocabulary. One concrete concept per question. Offer clear, distinct answer choices.",
    "cognitive-disability": "Use simple vocabulary. One concrete concept per question. Offer clear, distinct answer choices.",
    motor: "Phrase all questions so they require no physical action to answer. Avoid 'draw', 'write out', or 'point to'.",
  };
  const lines: string[] = [];
  for (const d of profile.disabilities) {
    const inst = disabilityMap[d.toLowerCase()];
    if (inst) lines.push(inst);
  }
  if (lines.length === 0) return "";
  return "\n\nStudent accessibility requirements:\n" + lines.map((l) => `- ${l}`).join("\n");
}

export async function generateQuiz(
  courseTitle: string,
  sectionSummaries: string[],
  studentProfile?: StudentProfileInput,
): Promise<Quiz> {
  const accessibilityInstructions = studentProfile
    ? buildQuizInstructions(studentProfile)
    : "";

  const response = await genai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Create a quiz for the course "${courseTitle}" based on these section summaries:

${sectionSummaries.map((s, i) => `${i + 1}. ${s}`).join("\n")}

Return JSON with this exact structure:
{
  "questions": [
    {
      "question": "The question text",
      "options": ["option A", "option B", "option C", "option D"],
      "correctIndex": 0,
      "explanation": "Why this answer is correct"
    }
  ]
}

Create 5-10 questions. Mix difficulty levels. Keep language clear and accessible.`,
          },
        ],
      },
    ],
    config: {
      systemInstruction:
        "You create educational quiz questions at different cognitive levels: recall, comprehension, and application. Respond with ONLY valid JSON, no markdown fences, no extra text." +
        accessibilityInstructions,
      responseMimeType: "application/json",
    },
  });

  return parseAIJson<Quiz>(response.text!);
}
