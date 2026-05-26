import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getUserByClerkId } from "@/lib/db/users";
import { getCourse } from "@/lib/db/courses";
import { getCourseContentByType, getCourseContentsByType, createCourseContent } from "@/lib/db/course-contents";
import { upsertProgress } from "@/lib/db/user-progress";
import { generateQuiz } from "@/lib/ai/quiz-generator";
import { quizSubmissionSchema } from "@/lib/validators";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await params;

  const user = await getUserByClerkId(clerkId);
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const course = await getCourse(courseId);

  if (!course || course.creatorId !== user.id || course.status !== "READY") {
    return NextResponse.json(
      { error: "Course not found or not ready" },
      { status: 404 },
    );
  }

  const url = new URL(request.url);
  const retake = url.searchParams.get("retake") === "true";

  // Check for existing quiz (skip if retake requested)
  if (!retake) {
    const existingQuiz = await getCourseContentByType(courseId, "QUIZ");
    if (existingQuiz) {
      try {
        return NextResponse.json(JSON.parse(existingQuiz.contentData as string));
      } catch {
        // corrupted quiz data, regenerate below
      }
    }
  }

  // Generate quiz from section summaries
  const sections = await getCourseContentsByType(courseId, "TEXT");

  const summaries = sections.flatMap((s) => {
    try {
      const data = JSON.parse(s.contentData as string);
      const summary = data.summary as string;
      return summary ? [summary] : [];
    } catch {
      return [];
    }
  });

  const quiz = await generateQuiz(course.title, summaries);

  // Cache as CourseContent
  await createCourseContent(courseId, {
    contentType: "QUIZ",
    contentData: JSON.stringify(quiz),
    orderIndex: 999,
  });

  return NextResponse.json(quiz);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await params;

  const user = await getUserByClerkId(clerkId);
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const postCourse = await getCourse(courseId);
  if (!postCourse || postCourse.creatorId !== user.id) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const parsed = quizSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues },
      { status: 400 },
    );
  }

  // Get quiz content
  const quizContent = await getCourseContentByType(courseId, "QUIZ");

  if (!quizContent) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  let quiz: { questions: Array<{ correctIndex: number; explanation: string }> };
  try {
    quiz = JSON.parse(quizContent.contentData as string);
  } catch {
    return NextResponse.json({ error: "Invalid quiz data" }, { status: 500 });
  }
  const { answers } = parsed.data;

  let correct = 0;
  const results = answers.map((a) => {
    const question = quiz.questions[a.questionIndex];
    const isCorrect = question?.correctIndex === a.selectedIndex;
    if (isCorrect) correct++;
    return {
      questionIndex: a.questionIndex,
      correct: isCorrect,
      correctIndex: question?.correctIndex,
      explanation: question?.explanation,
    };
  });

  const score = quiz.questions.length > 0 ? correct / quiz.questions.length : 0;

  // Save progress
  await upsertProgress(user.id, courseId, quizContent.id, {
    completed: true,
    performanceData: JSON.stringify({ score, correct, total: quiz.questions.length, results }),
  });

  return NextResponse.json({ score, correct, total: quiz.questions.length, results });
}
