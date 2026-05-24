import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getUserByClerkId } from "@/lib/db/users";
import { getCourse } from "@/lib/db/courses";
import { getCourseContent, updateCourseContent } from "@/lib/db/course-contents";
import { generateSpeech } from "@/lib/ai/tts";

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
  if (!course || course.creatorId !== user.id) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const { contentId } = await request.json();
  if (!contentId) {
    return NextResponse.json(
      { error: "contentId required" },
      { status: 400 },
    );
  }

  const content = await getCourseContent(courseId, contentId);

  if (!content) {
    return NextResponse.json({ error: "Content not found" }, { status: 404 });
  }

  // Check if audio already cached
  let metadata: Record<string, unknown> = {};
  try {
    metadata = JSON.parse((content.metadata as string) || "{}");
  } catch { /* use empty metadata */ }
  if (metadata.audioUrl) {
    return NextResponse.json({ audioUrl: metadata.audioUrl });
  }

  // Generate TTS from content body
  let contentData: { body?: string; summary?: string } = {};
  try {
    contentData = JSON.parse(content.contentData as string);
  } catch {
    return NextResponse.json({ error: "Invalid content data" }, { status: 500 });
  }
  const text = contentData.body || contentData.summary || "";

  if (!text) {
    return NextResponse.json(
      { error: "No text content to convert" },
      { status: 400 },
    );
  }

  // Strip markdown for cleaner speech
  const plainText = text
    .replace(/#{1,6}\s/g, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`[^`]+`/g, "");

  const audioUrl = await generateSpeech(plainText, content.id);

  // Cache audio URL in metadata
  await updateCourseContent(courseId, content.id, {
    metadata: JSON.stringify({ ...metadata, audioUrl }),
  });

  return NextResponse.json({ audioUrl });
}
