import { genai, GEMINI_MODEL } from "@/lib/ai/vertex";

export type TutorHistoryTurn = {
  role: "user" | "model";
  text: string;
};

export type TutorSection = {
  title: string;
  summary: string;
};

export type TutorLearnerProfile = {
  disabilities?: string[];
  preferences?: string[];
} | null;

export type StreamTutorReplyArgs = {
  course: { title: string; description?: string | null };
  contents: TutorSection[];
  learnerProfile: TutorLearnerProfile;
  history: TutorHistoryTurn[];
  userMessage: string;
};

const DISABILITY_GUIDANCE: Record<string, string> = {
  blind:
    "The learner is blind. Do NOT reference visual elements, colors, diagrams, or 'see/look' language. Describe everything through non-visual means.",
  visual:
    "The learner has a visual impairment. Avoid relying on visual references; describe ideas through words and structure.",
  dyslexia:
    "The learner has dyslexia. Use short sentences, plain words, clear structure, and avoid dense paragraphs.",
  adhd:
    "The learner has ADHD. Keep answers concise, use bullet points, and break ideas into small chunks.",
  cognitive:
    "The learner has a cognitive disability. Use simple vocabulary, short sentences, and concrete examples.",
  autism:
    "The learner is autistic. Use literal, direct language. Avoid idioms, sarcasm, and ambiguous phrasing.",
  deaf:
    "The learner is deaf or hard of hearing. Do NOT reference audio cues, sounds, or 'listen/hear' language.",
  hearing:
    "The learner has a hearing impairment. Avoid audio references.",
  motor:
    "The learner has a motor disability. Do NOT instruct physical actions (typing fast, clicking quickly, drawing by hand, etc.).",
};

function buildAccessibilityGuidance(profile: TutorLearnerProfile): string {
  if (!profile || !profile.disabilities || profile.disabilities.length === 0) {
    return "No specific accessibility needs were declared. Use clear, friendly language.";
  }
  const lines: string[] = [];
  for (const d of profile.disabilities) {
    const key = d.toLowerCase();
    const match =
      DISABILITY_GUIDANCE[key] ??
      Object.entries(DISABILITY_GUIDANCE).find(([k]) => key.includes(k))?.[1];
    if (match) lines.push(`- ${match}`);
  }
  if (lines.length === 0) {
    return "Use clear, friendly language tuned for accessibility.";
  }
  return `Adapt every answer to these learner needs:\n${lines.join("\n")}`;
}

function buildSystemPrompt(args: {
  course: StreamTutorReplyArgs["course"];
  contents: TutorSection[];
  learnerProfile: TutorLearnerProfile;
}): string {
  const sectionList = args.contents.length
    ? args.contents
        .map((s, i) => `${i + 1}. ${s.title}\n   Summary: ${s.summary}`)
        .join("\n")
    : "(No section summaries available.)";

  return [
    `You are the Live Tutor for the course "${args.course.title}".`,
    args.course.description ? `Course description: ${args.course.description}` : "",
    "You are a patient, friendly subject expert who personally taught this course. You answer follow-up questions from a student studying this course.",
    "",
    "Course outline (use this as your grounding — do NOT invent unrelated material):",
    sectionList,
    "",
    "Learner accessibility profile:",
    buildAccessibilityGuidance(args.learnerProfile),
    "",
    "Style rules:",
    "- Stay on-topic for this course. If the question is unrelated, gently redirect.",
    "- Be concise. Prefer short paragraphs and bullets when explaining steps.",
    "- Use markdown for structure (headings sparingly, bullets, **bold** for key terms).",
    "- If you are uncertain, say so honestly rather than inventing facts.",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function* streamTutorReply(
  args: StreamTutorReplyArgs,
): AsyncGenerator<string, void, unknown> {
  const systemInstruction = buildSystemPrompt({
    course: args.course,
    contents: args.contents,
    learnerProfile: args.learnerProfile,
  });

  const historyContents = args.history.map((h) => ({
    role: h.role,
    parts: [{ text: h.text }],
  }));

  const contents = [
    ...historyContents,
    { role: "user" as const, parts: [{ text: args.userMessage }] },
  ];

  const stream = await genai.models.generateContentStream({
    model: GEMINI_MODEL,
    contents,
    config: { systemInstruction },
  });

  for await (const chunk of stream) {
    const text = chunk.text;
    if (text) yield text;
  }
}
