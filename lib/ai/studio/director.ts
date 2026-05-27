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
 * Wrap an awaitable in a safe fallback so a single agent failure doesn't
 * abort the surrounding section/course pipeline. Logs the failure with a
 * label so it shows up in production traces.
 */
async function tolerate<T>(
  label: string,
  fn: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[studio:tolerate] ${label} failed: ${msg}`);
    return fallback;
  }
}

/**
 * Build a placeholder draft when the Subject-Matter Expert hard-fails on a
 * section even after a retry. The course still ships; the failed section
 * carries a clear error message and a "regenerate this section" hint that
 * the UI can render.
 */
function buildErrorDraft(section: SectionOutline, reason: string): SectionDraft {
  return {
    title: section.title,
    domain: "general",
    body: [
      `> _This section could not be generated automatically: ${reason}._`,
      "",
      "**Learning objective**",
      "",
      section.learningObjective,
      "",
      "**Key points the section was meant to cover**",
      "",
      ...section.keyPoints.map((p) => `- ${p}`),
      "",
      "_Open the course menu to retry generation for this section._",
    ].join("\n"),
    summary: `Generation failed for "${section.title}". Retry from the course menu.`,
    keyTerms: [],
  };
}

/**
 * Run the full multi-agent learning pipeline.
 *
 * Failure model: a single section's failure DOES NOT abort the course.
 * Per-agent failures (visual director, critic, fact checker, accessibility
 * editor) are tolerated with safe fallbacks. Only if the Subject-Matter
 * Expert fails after its built-in retry do we mark the section as failed
 * and continue with the rest.
 */
export async function produceLearningExperience(
  input: StudioInput,
): Promise<StudioOutput> {
  console.log("[studio:director] === START ===");
  const { sources, profile } = input;

  // 1) Outline — if this fails the whole course can't proceed.
  const outline = await planOutline(sources, profile);

  // 2) Sections — isolated per-section, concurrent across sections.
  let totalRevisions = 0;
  let factCheckIssueCount = 0;
  let failedSectionCount = 0;
  const scoreList: number[] = [];

  const finals: FinalSection[] = await withConcurrency(
    outline.sections.map((section, idx) => async () => {
      const tag = `section ${idx + 1}/${outline.sections.length} "${section.title}"`;
      console.log(`[studio:director] ${tag}`);

      // 2a) Subject-Matter Expert with hard-failure isolation.
      let draft: SectionDraft;
      let sectionFailed = false;
      try {
        draft = await writeSection({
          courseTitle: outline.title,
          section,
          sources,
          profile,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[studio:director] ${tag} subject-expert FAILED: ${msg}`);
        failedSectionCount += 1;
        sectionFailed = true;
        draft = buildErrorDraft(section, msg);
      }

      // 2b) Visuals (planning + rendering) — degrade gracefully.
      const visuals: RenderedVisual[] = sectionFailed
        ? []
        : await tolerate(
            `${tag} visual director`,
            async () => {
              const specs = await planVisualsForSection({
                sectionTitle: draft.title,
                sectionBody: draft.body,
                profile,
              });
              return Promise.all(
                specs.map(async (spec): Promise<RenderedVisual> => {
                  try {
                    if (spec.kind === "mermaid") return await renderMermaid(spec);
                    if (spec.kind === "manim") return await renderManim(spec);
                    if (spec.kind === "imagen")
                      return { spec, renderStatus: "deferred" };
                    return { spec, renderStatus: "skipped" };
                  } catch (err) {
                    console.warn(
                      `[studio:director] ${tag} visual render failed (${spec.kind}): ${(err as Error).message}`,
                    );
                    return { spec, renderStatus: "skipped" };
                  }
                }),
              );
            },
            [],
          );

      // 2c) Critic + revision loop — degrade to neutral score on failure.
      let qualityScore = sectionFailed ? 0 : 7;
      let revisions = 0;

      if (!sectionFailed) {
        const critique = await tolerate(
          `${tag} critic`,
          () => scoreSection(draft, section.learningObjective),
          { score: 7, feedback: "(critic unavailable)", needsRevision: false },
        );
        qualityScore = critique.score;

        if (critique.needsRevision) {
          const factCheck = await tolerate(
            `${tag} fact-checker`,
            () => verifyClaims(draft, sources),
            { verified: true, issues: [] },
          );
          if (!factCheck.verified)
            factCheckIssueCount += factCheck.issues.length;

          const feedback = [
            `Critic score=${critique.score}/10. Critic feedback: ${critique.feedback}`,
            factCheck.issues.length
              ? `Fact-check issues:\n${factCheck.issues
                  .map((i) => `- "${i.claim}" — ${i.problem}`)
                  .join("\n")}`
              : "Fact-check passed.",
          ].join("\n");

          console.log(`[studio:director] ${tag} revising (round 1)`);
          try {
            draft = await writeSection({
              courseTitle: outline.title,
              section,
              sources,
              profile,
              revisionFeedback: feedback,
            });
            revisions = 1;
            totalRevisions += 1;
            const recritique = await tolerate(
              `${tag} critic-rev2`,
              () => scoreSection(draft, section.learningObjective),
              critique,
            );
            qualityScore = recritique.score;
          } catch (err) {
            console.warn(
              `[studio:director] ${tag} revision failed; keeping first draft: ${(err as Error).message}`,
            );
          }
        }
      }

      scoreList.push(qualityScore);

      // 2d) Accessibility adaptation — degrade to unadapted draft on failure.
      const adapted = sectionFailed
        ? { body: draft.body, summary: draft.summary, audioDescription: undefined as string | undefined }
        : await tolerate(
            `${tag} accessibility editor`,
            async () => {
              const out = await adaptForLearner(draft, profile);
              return {
                body: out.body,
                summary: out.summary,
                audioDescription: out.audioDescription,
              };
            },
            { body: draft.body, summary: draft.summary, audioDescription: undefined as string | undefined },
          );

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
        qualityScore,
        revisions,
      } satisfies FinalSection;
    }),
    5,
  );

  // 3) Assessments — tolerate failure so the course still ships without a quiz.
  const assessments = await tolerate(
    "assessment-designer",
    () =>
      designAssessments({
        outline,
        sections: finals.map((f) => f.draft),
        profile,
      }),
    { quiz: { questions: [] }, exercises: [] },
  );

  const averageScore = scoreList.length
    ? scoreList.reduce((a, b) => a + b, 0) / scoreList.length
    : 0;
  const qualityReport = {
    averageScore,
    sectionsRevised: totalRevisions,
    factCheckIssues: factCheckIssueCount,
    failedSections: failedSectionCount,
  };

  console.log(
    `[studio:director] === DONE === avgScore=${averageScore.toFixed(2)} revised=${totalRevisions} failed=${failedSectionCount}`,
  );

  return {
    outline,
    sections: finals,
    quiz: assessments.quiz,
    exercises: assessments.exercises,
    qualityReport,
  };
}
