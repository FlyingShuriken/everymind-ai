import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { TutorChat } from "@/components/courses/tutor-chat";

describe("TutorChat", () => {
  afterEach(() => cleanup());

  it("renders course title in header heading", () => {
    render(
      <TutorChat
        courseId="c1"
        courseTitle="Biology 101"
        onClose={() => {}}
      />,
    );
    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading).toHaveTextContent("Biology 101");
  });

  it("shows three suggestion chips derived from the course title", () => {
    render(
      <TutorChat
        courseId="c1"
        courseTitle="Photosynthesis"
        onClose={() => {}}
      />,
    );
    expect(
      screen.getByRole("button", { name: /basics of Photosynthesis/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /real-world example from Photosynthesis/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Quiz me on Photosynthesis/i }),
    ).toBeInTheDocument();
  });

  it("invokes onClose when the close button is clicked", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <TutorChat courseId="c1" courseTitle="x" onClose={onClose} />,
    );
    await user.click(
      screen.getByRole("button", { name: /close tutor chat/i }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("invokes onClose on Escape key", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TutorChat courseId="c1" courseTitle="x" onClose={onClose} />);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("renders an aria-live conversation log", () => {
    render(<TutorChat courseId="c1" courseTitle="x" onClose={() => {}} />);
    const region = screen.getByRole("complementary", {
      name: /live tutor chat/i,
    });
    const log = within(region).getByRole("log");
    expect(log).toHaveAttribute("aria-live", "polite");
  });
});
