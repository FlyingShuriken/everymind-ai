import type {
  CourseOutline,
  InteractiveContent,
  LearnerProfile,
  Quiz,
  SectionDraft,
} from "../types";
import { callJsonModel } from "../utils";

const QUIZ_SYSTEM = `You design course-level quizzes that mix Bloom's levels deliberately (recall, comprehension, application, analysis). Distractors must be plausibly wrong — drawn from common misconceptions, not random text. Every question is grounded in the provided section summaries.

Respond with ONLY valid JSON. No fences.`;

const EXERCISE_SYSTEM = `You design per-section interactive exercises. Mix exercise types: fill-in-blank, multiple-choice, short-answer. Test understanding, not just recall. All content must be grounded in the section.

Adapt for the learner:
- motor: avoid exercises that demand typing long answers — prefer multiple-choice and short fill-in-blanks.
- dyslexia: shorten question stems; avoid double negatives.
- cognitive: prefer multiple-choice; keep vocabulary simple.
- blind: ensure no exercise depends on a visual reference.

Respond with ONLY valid JSON. No fences.`;

function profileLine(profile: LearnerProfile): string {
  return `Learner disabilities: ${profile.disabilities.join(", ") || "none"}`;
}

export async function designAssessments(args: {
  outline: CourseOutline;
  sections: SectionDraft[];
  profile: LearnerProfile;
}): Promise<{ quiz: Quiz; exercises: InteractiveContent[] }> {
  console.log("[studio:assessment-designer] designing quiz + exercises");

  const summaries = args.sections
    .map((s, i) => `${i + 1}. ${s.title}\n${s.summary}`)
    .join("\n\n");

  const quizPrompt = `Create a 5–10 question multiple-choice quiz for "${args.outline.title}".

${profileLine(args.profile)}

SECTION SUMMARIES:
${summaries}

Output JSON:
{
  "questions": [
    {
      "question": "...",
      "options": ["A", "B", "C", "D"],
      "correctIndex": 0,
      "explanation": "Why this is correct, referencing the section.",
      "bloomLevel": "recall | comprehension | application | analysis"
    }
  ]
}

Mix Bloom's levels. Make distractors plausible.`;

  const quizPromise = callJsonModel<Quiz>({
    systemInstruction: QUIZ_SYSTEM,
    userPrompt: quizPrompt,
  });

  const exercisesPromises = args.sections.map(async (section) => {
    const exercisePrompt = `Create 3 interactive exercises for the section "${section.title}".

${profileLine(args.profile)}

SECTION BODY:
${section.body.slice(0, 2500)}

SECTION SUMMARY:
${section.summary}

Output JSON:
{
  "sectionTitle": "${section.title.replace(/"/g, '\\"')}",
  "exercises": [
    {
      "type": "fill-in-blank",
      "question": "Complete the sentence:",
      "sentence": "The ___ is responsible for ...",
      "correctAnswer": "term",
      "hint": "...",
      "explanation": "..."
    },
    {
      "type": "multiple-choice",
      "question": "...",
      "options": ["A","B","C","D"],
      "correctAnswer": 0,
      "hint": "...",
      "explanation": "..."
    },
    {
      "type": "short-answer",
      "question": "...",
      "correctAnswer": "Sample answer: ...",
      "explanation": "..."
    }
  ]
}

Use a mix of types. Ground every exercise in the section body.`;

    return callJsonModel<InteractiveContent>({
      systemInstruction: EXERCISE_SYSTEM,
      userPrompt: exercisePrompt,
    });
  });

  const [quiz, exercises] = await Promise.all([
    quizPromise,
    Promise.all(exercisesPromises),
  ]);
  console.log(
    `[studio:assessment-designer] quiz=${quiz.questions.length}q exercises=${exercises.length} sections`,
  );
  return { quiz, exercises };
}
