import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getUserByClerkId } from "@/lib/db/users";
import { getCourse } from "@/lib/db/courses";
import { getCourseContents } from "@/lib/db/course-contents";
import { getStudentProfile } from "@/lib/db/student-profiles";
import { getLearningProfile } from "@/lib/db/learning-profiles";
import {
  streamTutorReply,
  type TutorHistoryTurn,
  type TutorLearnerProfile,
  type TutorSection,
} from "@/lib/ai/tutor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sse(obj: unknown): string {
  return `data: ${JSON.stringify(obj)}\n\n`;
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

  const course = await getCourse(courseId);
  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }
  if (course.creatorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { history?: TutorHistoryTurn[]; message?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }
  const history: TutorHistoryTurn[] = Array.isArray(body.history)
    ? body.history
        .filter(
          (h): h is TutorHistoryTurn =>
            !!h &&
            (h.role === "user" || h.role === "model") &&
            typeof h.text === "string",
        )
        .slice(-16)
    : [];

  // Load section summaries (TEXT only)
  const rawContents = await getCourseContents(courseId);
  const sections: TutorSection[] = rawContents
    .filter((c) => c.contentType === "TEXT")
    .map((c) => {
      try {
        const data = JSON.parse(c.contentData) as {
          title?: string;
          summary?: string;
        };
        return {
          title: data.title ?? "Untitled section",
          summary: data.summary ?? "",
        };
      } catch {
        return { title: "Untitled section", summary: "" };
      }
    });

  // Learner profile: prefer student profile if attached, else learning profile
  let learnerProfile: TutorLearnerProfile = null;
  if (course.studentProfileId) {
    const sp = await getStudentProfile(course.studentProfileId);
    if (sp) {
      learnerProfile = {
        disabilities: sp.disabilities,
        preferences: sp.preferences,
      };
    }
  }
  if (!learnerProfile) {
    const lp = await getLearningProfile(user.id);
    if (lp) {
      learnerProfile = {
        disabilities: lp.disabilities,
        preferences: lp.preferences,
      };
    }
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      try {
        const gen = streamTutorReply({
          course: { title: course.title, description: course.description },
          contents: sections,
          learnerProfile,
          history,
          userMessage: message,
        });
        for await (const chunk of gen) {
          controller.enqueue(encoder.encode(sse({ text: chunk })));
        }
        controller.enqueue(encoder.encode(sse({ done: true })));
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Tutor stream failed";
        controller.enqueue(encoder.encode(sse({ error: msg })));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
