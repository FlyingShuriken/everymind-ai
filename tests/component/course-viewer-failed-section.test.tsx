/**
 * Tests for the failed-section UI in CourseViewer.
 *
 * We mock the heavy markdown / mermaid / katex pipeline at the module level
 * because they're irrelevant to the failed-section affordance and would
 * inflate test setup time.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

vi.mock("react-markdown", () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    // eslint-disable-next-line @next/next/no-img-element
    <div data-testid="md">{children}</div>,
}));
vi.mock("remark-math", () => ({ default: () => undefined }));
vi.mock("rehype-katex", () => ({ default: () => undefined }));

import { CourseViewer } from "@/components/courses/course-viewer";

const okMetadata = JSON.stringify({
  qualityScore: 8,
  failed: false,
  outlineSection: {
    title: "Good section",
    learningObjective: "x",
    keyPoints: ["a"],
  },
});

const failedMetadata = JSON.stringify({
  qualityScore: 0,
  failed: true,
  outlineSection: {
    title: "Bad section",
    learningObjective: "y",
    keyPoints: ["b"],
  },
});

const sectionData = (title: string) =>
  JSON.stringify({
    title,
    body: "body text",
    summary: "sum",
    keyTerms: [],
  });

describe("CourseViewer — failed section", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders the failed banner + Regenerate button on a failed section", () => {
    render(
      <CourseViewer
        courseId="c1"
        contents={[
          {
            id: "ok-1",
            contentType: "TEXT",
            contentData: sectionData("Good section"),
            metadata: okMetadata,
          },
          {
            id: "fail-1",
            contentType: "TEXT",
            contentData: sectionData("Bad section"),
            metadata: failedMetadata,
          },
        ]}
      />,
    );

    expect(
      screen.getByText(/this section failed to generate/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /regenerate section/i }),
    ).toBeInTheDocument();
    // "Failed" status pill in the section summary
    expect(screen.getByLabelText(/generation failed/i)).toBeInTheDocument();
  });

  it("does not render the failed banner on healthy sections", () => {
    render(
      <CourseViewer
        courseId="c1"
        contents={[
          {
            id: "ok-1",
            contentType: "TEXT",
            contentData: sectionData("Good section"),
            metadata: okMetadata,
          },
        ]}
      />,
    );
    expect(
      screen.queryByText(/this section failed to generate/i),
    ).not.toBeInTheDocument();
  });

  it("calls the regenerate endpoint and triggers onSectionRegenerated on success", async () => {
    const onSectionRegenerated = vi.fn();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const user = userEvent.setup();
    render(
      <CourseViewer
        courseId="course-123"
        contents={[
          {
            id: "fail-1",
            contentType: "TEXT",
            contentData: sectionData("Bad section"),
            metadata: failedMetadata,
          },
        ]}
        onSectionRegenerated={onSectionRegenerated}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /regenerate section/i }),
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/course-123/contents/fail-1/regenerate",
        { method: "POST" },
      );
      expect(onSectionRegenerated).toHaveBeenCalledTimes(1);
    });
  });

  it("shows an error toast and does NOT call the callback on failure", async () => {
    const onSectionRegenerated = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "boom" }), { status: 500 }),
    );

    const { toast } = await import("sonner");

    const user = userEvent.setup();
    render(
      <CourseViewer
        courseId="c1"
        contents={[
          {
            id: "fail-1",
            contentType: "TEXT",
            contentData: sectionData("Bad section"),
            metadata: failedMetadata,
          },
        ]}
        onSectionRegenerated={onSectionRegenerated}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /regenerate section/i }),
    );

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("boom");
      expect(onSectionRegenerated).not.toHaveBeenCalled();
    });
  });
});
