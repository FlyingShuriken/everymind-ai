import { planOutline } from "./agents/curriculum-architect";
import { writeSection } from "./agents/subject-expert";
import { planVisualsForSection } from "./agents/visual-director";
import { renderMermaid } from "./agents/mermaid-engineer";
import { renderManim } from "./agents/manim-engineer";
import { scoreSection } from "./agents/pedagogical-critic";
import { verifyClaims } from "./agents/fact-checker";
import { adaptForLearner } from "./agents/accessibility-editor";
import { designAssessments } from "./agents/assessment-designer";
import type {
  FinalSection,
  RenderedVisual,
  SectionDraft,
  SectionOutline,
  StudioInput,
  StudioOutput,
} from "./types";
import { withConcurrency } from "./utils";

/**
 * Run the full multi-agent learning pipeline.
 */
export async function produceLearningExperience(
  input: StudioInput,
): Promise<StudioOutput> {
  console.log("[studio:director] === START ===");
  const { sources, profile } = input;

  // 1) Outline
  const outline = await planOutline(sources, profile);

  // 2) Sections — concurrent across sections, sequential within
  let totalRevisions = 0;
  let factCheckIssueCount = 0;
  let scoreSum = 0;

  const finals: FinalSection[] = await withConcurrency(
    outline.sections.map((section, idx) => async () => {
      console.log(
        `[studio:director] section ${idx + 1}/${outline.sections.length}: "${section.title}"`,
      );

      let draft = await writeSection({
        courseTitle: outline.title,
        section,
        sources,
        profile,
      });

      // Plan + render visuals (parallel within a section)
      const visualSpecs = await planVisualsForSection({
        sectionTitle: draft.title,
        sectionBody: draft.body,
        profile,
      });

      const visuals: RenderedVisual[] = await Promise.all(
        visualSpecs.map(async (spec): Promise<RenderedVisual> => {
          if (spec.kind === "mermaid") return renderMermaid(spec);
          if (spec.kind === "manim") return renderManim(spec);
          if (spec.kind === "imagen") {
            // Imagen is deferred to the route layer (existing pipeline).
            return { spec, renderStatus: "deferred" };
          }
          return { spec, renderStatus: "skipped" };
        }),
      );

      // Critic loop
      let critique = await scoreSection(draft, section.learningObjective);
      let revisions = 0;
      if (critique.needsRevision) {
        const factCheck = await verifyClaims(draft, sources);
        if (!factCheck.verified) factCheckIssueCount += factCheck.issues.length;

        const feedback = [
          `Critic score=${critique.score}/10. Critic feedback: ${critique.feedback}`,
          factCheck.issues.length
            ? `Fact-check issues:\n${factCheck.issues
                .map((i) => `- "${i.claim}" — ${i.problem}`)
                .join("\n")}`
            : "Fact-check passed.",
        ].join("\n");

        console.log(
          `[studio:director] revising "${section.title}" (round 1)`,
        );
        draft = await writeSection({
          courseTitle: outline.title,
          section,
          sources,
          profile,
          revisionFeedback: feedback,
        });
        revisions = 1;
        totalRevisions += 1;
        critique = await scoreSection(draft, section.learningObjective);
      }

      scoreSum += critique.score;

      // Accessibility adaptation
      const adapted = await adaptForLearner(draft, profile);
      const adaptedDraft: SectionDraft = {
        ...draft,
        body: adapted.body,
        summary: adapted.summary,
      };

      return {
        outline: section as SectionOutline,
        draft: adaptedDraft,
        visuals,
        audioDescription: adapted.audioDescription,
        qualityScore: critique.score,
        revisions,
      } satisfies FinalSection;
    }),
    5,
  );

  // 3) Assessments
  const { quiz, exercises } = await designAssessments({
    outline,
    sections: finals.map((f) => f.draft),
    profile,
  });

  const qualityReport = {
    averageScore: finals.length ? scoreSum / finals.length : 0,
    sectionsRevised: totalRevisions,
    factCheckIssues: factCheckIssueCount,
  };

  console.log(
    `[studio:director] === DONE === avgScore=${qualityReport.averageScore.toFixed(2)} revised=${qualityReport.sectionsRevised}`,
  );

  return { outline, sections: finals, quiz, exercises, qualityReport };
}
