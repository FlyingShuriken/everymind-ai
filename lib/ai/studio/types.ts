/**
 * Shared types for the EveryMind Studio multi-agent pipeline.
 */

export type Disability =
  | "adhd"
  | "dyslexia"
  | "deaf"
  | "hard-of-hearing"
  | "blind"
  | "low-vision"
  | "autism"
  | "cognitive"
  | "motor";

export interface LearnerProfile {
  disabilities: string[];
  preferences: string[];
  accessibilityNeeds: {
    fontSize: string;
    highContrast: boolean;
    reducedMotion: boolean;
    screenReaderOptimized: boolean;
  };
}

export interface SectionOutline {
  title: string;
  learningObjective: string;
  keyPoints: string[];
  relevantContent?: string;
}

export interface CourseOutline {
  title: string;
  description: string;
  sections: SectionOutline[];
}

export interface KeyTerm {
  term: string;
  definition: string;
}

export interface SectionDraft {
  title: string;
  body: string;
  summary: string;
  keyTerms: KeyTerm[];
  /** Subject domain classification — drives visual + writing style choices */
  domain?: "math" | "cs" | "science" | "humanities" | "general";
}

export type VisualKind = "mermaid" | "manim" | "imagen" | "none";

export interface VisualSpec {
  kind: VisualKind;
  /** Plain-language concept this visual should communicate. */
  concept: string;
  /** Suggested diagram subtype / style hints for the engineer agent. */
  hint?: string;
  /** Optional caption for accessibility. */
  caption?: string;
}

export interface RenderedVisual {
  spec: VisualSpec;
  /** For mermaid: the diagram source. For manim: the Python code. Empty for none/imagen. */
  source?: string;
  /** Status marker — useful for downstream renderers. */
  renderStatus?: "ready" | "code-only" | "deferred" | "skipped";
}

export interface FinalSection {
  outline: SectionOutline;
  draft: SectionDraft;
  visuals: RenderedVisual[];
  audioDescription?: string;
  qualityScore: number;
  revisions: number;
}

export interface QuizQuestion {
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  bloomLevel?: string;
}

export interface Quiz {
  questions: QuizQuestion[];
}

export type ExerciseType = "fill-in-blank" | "multiple-choice" | "short-answer";

export interface Exercise {
  type: ExerciseType;
  question: string;
  sentence?: string;
  options?: string[];
  correctAnswer: string | number;
  hint?: string;
  explanation: string;
}

export interface InteractiveContent {
  sectionTitle: string;
  exercises: Exercise[];
}

export interface StudioInput {
  /** Combined source material text/summaries used to ground all agents. */
  sources: string[];
  profile: LearnerProfile;
}

export interface QualityReport {
  averageScore: number;
  sectionsRevised: number;
  factCheckIssues: number;
  /** Sections whose Subject-Matter Expert call hard-failed even after retry. */
  failedSections: number;
}

export interface StudioOutput {
  outline: CourseOutline;
  sections: FinalSection[];
  quiz: Quiz;
  exercises: InteractiveContent[];
  qualityReport: QualityReport;
}
