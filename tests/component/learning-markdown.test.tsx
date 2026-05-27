import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { LearningMarkdown } from "@/components/courses/learning-markdown";

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn().mockResolvedValue({
      svg: '<svg viewBox="0 0 10 10"><text>Graph</text></svg>',
    }),
  },
}));

describe("LearningMarkdown", () => {
  it("renders structured lesson markdown as readable semantic blocks", () => {
    render(
      <LearningMarkdown>
        {[
          "## Big idea",
          "",
          "This is a short paragraph with **one key term**.",
          "",
          "### Code example",
          "",
          "```ts",
          "const total = 2 + 2;",
          "```",
          "",
          "| Term | Meaning |",
          "| --- | --- |",
          "| Focus | One idea at a time |",
        ].join("\n")}
      </LearningMarkdown>,
    );

    expect(
      screen.getByRole("heading", { name: "Big idea", level: 2 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Code example", level: 3 }),
    ).toBeInTheDocument();
    expect(screen.getByText("const total = 2 + 2;")).toBeInTheDocument();

    const table = screen.getByRole("table");
    expect(
      within(table).getByRole("columnheader", { name: "Term" }),
    ).toBeInTheDocument();
    expect(within(table).getByText("One idea at a time")).toBeInTheDocument();
  });

  it("renders equations and Mermaid diagrams instead of flattening them", async () => {
    render(
      <LearningMarkdown>
        {[
          "## Math and graph",
          "",
          "$$",
          "E = mc^2",
          "$$",
          "",
          "```mermaid",
          "graph TD",
          "A-->B",
          "```",
        ].join("\n")}
      </LearningMarkdown>,
    );

    expect(document.querySelector(".katex-display")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("img", { name: "Mermaid diagram" }))
        .toBeInTheDocument();
    });
  });
});
