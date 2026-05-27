# Architecture — EveryMind Studio

The Studio is a multi-agent system that replaces the original single-pipeline Gemini approach. This document explains how the agents collaborate, what each one owns, and the design rules that govern them.

---

## Design principles

1. **Architecture is the adaptation.** Accessibility decisions live at the orchestration level, not in prompt suffixes. The Director short-circuits the entire Visual pipeline for blind learners; it does not "ask the model to be more inclusive."
2. **Specialist > generalist.** One Gemini wearing nine hats produces generic output. Nine agents with focused prompts, tools, and rubrics produce higher-fidelity content.
3. **Critique before ship.** Every section passes through a Pedagogical Critic and (conditionally) a Fact Checker. Revisions cap at 1 to keep latency bounded.
4. **Composable media.** The Visual Director routes per-concept across multiple rendering engines — Mermaid (cheap, inline), Manim (programmatic animation), Imagen (photoreal). Each medium is chosen for the concept, not as a default.
5. **Traceability.** Every agent logs `[studio:*]` progress markers. Sections carry `qualityScore` + `revisions` in metadata. The studio returns a `QualityReport`.

---

## The pipeline

```
                    ┌──────────────────────┐
                    │ produceLearning      │
                    │ Experience()         │ ← lib/ai/studio/index.ts
                    └──────────┬───────────┘
                               │
                    ┌──────────▼───────────┐
                    │    Director           │ ← orchestrates the graph
                    └──────────┬───────────┘
                               │
       ┌───────────────────────┼───────────────────────────┐
       │                       │                           │
   ┌───▼───────┐    ┌──────────▼─────────┐      ┌──────────▼──────────┐
   │ Curriculum│    │ Subject-Matter      │      │ Assessment Designer │
   │ Architect │    │ Expert × N sections │      │ (quiz + exercises) │
   └───────────┘    │ (concurrency: 5)    │      └─────────────────────┘
                    └──────────┬─────────┘
                               │
                    ┌──────────▼─────────┐
                    │ Visual Director    │
                    │ per-section        │
                    └────┬────┬─────┬────┘
                         │    │     │
                  ┌──────▼┐ ┌─▼──┐ ┌▼──────┐
                  │Mermaid│ │Manim│ │imagen│
                  │Engineer│ │Engr.│ │(deferred)│
                  └────┬───┘ └──┬─┘ └───┬───┘
                       │        │       │
                       └────┬───┴───────┘
                            │
                  ┌─────────▼──────────┐
                  │ Pedagogical Critic │
                  │   score 0–10       │
                  └─────────┬──────────┘
                            │
                  ┌─────────▼──────────┐
                  │ Fact Checker       │  ◄─ runs only when critic flags
                  └─────────┬──────────┘     needsRevision (score < 7)
                            │
                  ┌─────────▼──────────┐
                  │ Subject Expert     │  ◄─ revision pass (max 1)
                  │ (with feedback)    │
                  └─────────┬──────────┘
                            │
                  ┌─────────▼──────────┐
                  │ Accessibility      │
                  │ Editor             │  ← structural rewrite per disability
                  └─────────┬──────────┘
                            │
                  ┌─────────▼──────────┐
                  │ FinalSection       │
                  │  + audioDescription│
                  │  + visuals[]       │
                  │  + qualityScore    │
                  └────────────────────┘
```

---

## Agent catalog

All agent files live under `lib/ai/studio/agents/` and follow the same shape: one focused export, < 200 lines, types imported from `../types.ts`, model calls via `../utils.ts`.

### 1. Curriculum Architect
**File:** `agents/curriculum-architect.ts`
**Input:** `sources: string[]`, `profile: LearnerProfile`
**Output:** `CourseOutline` — title, description, 5–8 sections with Bloom's-verb learning objectives, keyPoints, prerequisite ordering

Reasons about pedagogical sequencing (concrete → abstract, simple → complex). Validates that every learning objective uses a measurable Bloom's verb ("explain", "apply", "analyze") and not "understand" or "know".

### 2. Subject-Matter Expert
**File:** `agents/subject-expert.ts`
**Input:** `courseTitle, section: SectionOutline, sources: string[], profile, revisionFeedback?`
**Output:** `SectionDraft` — title, markdown body, summary, keyTerms, domain classification

Classifies topic domain (`math | cs | science | humanities | general`) and adapts writing style accordingly. Accepts revision feedback from the Pedagogical Critic for a second pass.

### 3. Visual Director
**File:** `agents/visual-director.ts`
**Input:** `sectionTitle, sectionBody, profile`
**Output:** `VisualSpec[]` (max 2 per section)

**Hard rules** (enforced in code, not prompt):
- `profile.disabilities.includes("blind")` → return `[]` immediately. No model call. No cost.
- Cap at 2 visuals/section.
- Filter out `kind: "none"`.

Routes per-concept:
- `mermaid` — flowcharts, sequence diagrams, timelines, taxonomies, system architectures, mind maps
- `manim` — algorithm execution traces, equation derivations, geometric transformations
- `imagen` — photoreal, anatomical, historical (deferred — kept as fallback)
- `none` — when no visual would aid learning

### 4. Mermaid Engineer
**File:** `agents/mermaid-engineer.ts`
**Input:** `VisualSpec`
**Output:** `RenderedVisual { source, renderStatus: "ready" }`

Generates plain Mermaid source (no fences). First line is a valid Mermaid header. 5–15 nodes. Inline-renderable in markdown via the viewer's `code` override.

### 5. Manim Engineer
**File:** `agents/manim-engineer.ts`
**Input:** `VisualSpec`
**Output:** `RenderedVisual { source, renderStatus: "code-only" }`

Generates complete Manim Python (`from manim import *` + one Scene subclass). Code is stored; rendering is deferred to a future sandbox integration (Vercel Sandbox / Modal). The viewer shows a placeholder card with collapsible source.

### 6. Pedagogical Critic
**File:** `agents/pedagogical-critic.ts`
**Input:** `SectionDraft, learningObjective`
**Output:** `{ score: 0-10, feedback: string, needsRevision: boolean }`

5-axis rubric: clarity, alignment with LO, example density, scaffolding, accessibility. `needsRevision = score < 7`. Output drives the revision loop.

### 7. Fact Checker
**File:** `agents/fact-checker.ts`
**Input:** `SectionDraft, sources: string[]`
**Output:** `{ verified: boolean, issues: Array<{claim, problem}> }`

Samples 3–5 factual claims from the section. Cross-references each against the source materials. Only invoked when the Critic flags revision; feeds issues into the SME revision prompt.

### 8. Accessibility Editor
**File:** `agents/accessibility-editor.ts`
**Input:** `SectionDraft, profile`
**Output:** `{ body, summary, audioDescription? }`

**Short-circuit:** if `profile.disabilities.length === 0`, returns original draft unchanged (no model call).

Otherwise applies disability-specific structural transformations:

| Disability | Transformation |
|---|---|
| `blind` | Strip visual references; expand essential visuals into prose; emit `audioDescription` field |
| `deaf` / `hard-of-hearing` | Strip audio references; provide text for any implied audio |
| `dyslexia` | Break long sentences; 3-sentence paragraph cap; common-word preference |
| `adhd` | Chunk into `####` sub-sections of <100 words; insert `> Quick check:` callouts |
| `cognitive` | 6th-grade vocab; repeat key ideas; inline glossary lines |
| `autism` | Replace idioms/metaphors with literal language; add explicit transitions |
| `motor` | Replace "write/draw/trace" → "think about/select/identify" |

Multiple disabilities stack; transformations are additive.

### 9. Assessment Designer
**File:** `agents/assessment-designer.ts`
**Input:** `outline, sections, profile`
**Output:** `{ quiz: Quiz, exercises: InteractiveContent[] }`

- **Quiz:** 5–10 multiple-choice items, Bloom-level mixed, plausibly-wrong distractors, profile-adapted phrasing
- **Exercises:** per-section mix of fill-in-blank / multiple-choice / short-answer, profile-adapted

---

## The Director (`lib/ai/studio/director.ts`)

```ts
async function produceLearningExperience({ sources, profile }): Promise<StudioOutput> {
  const outline = await curriculumArchitect.planOutline(sources, profile);

  const sections = await withConcurrency(
    outline.sections.map((sec) => async () => {
      let draft = await subjectExpert.writeSection({ courseTitle, sec, sources, profile });

      const visuals = await visualDirector.planVisualsForSection({ ... });
      const rendered = await Promise.all(visuals.map(routeToEngineer));

      let critique = await pedagogicalCritic.scoreSection(draft, sec.learningObjective);

      if (critique.needsRevision) {
        const factCheck = await factChecker.verifyClaims(draft, sources);
        draft = await subjectExpert.writeSection({
          ...,
          revisionFeedback: { critique, factCheck },
        });
        critique = await pedagogicalCritic.scoreSection(draft, sec.learningObjective);
      }

      const adapted = await accessibilityEditor.adaptForLearner(draft, profile);

      return {
        outline: sec,
        draft: { ...draft, body: adapted.body, summary: adapted.summary },
        visuals: rendered,
        audioDescription: adapted.audioDescription,
        qualityScore: critique.score,
        revisions: critique.needsRevision ? 1 : 0,
      };
    }),
    5, // concurrency
  );

  const { quiz, exercises } = await assessmentDesigner.designAssessments(outline, sections, profile);

  return { outline, sections, quiz, exercises, qualityReport };
}
```

---

## Content storage model

The generate route (`app/api/courses/[courseId]/generate/route.ts`) persists Studio output as Firestore `CourseContent` subcollection entries:

| `contentType` | `contentData` (JSON string) | Source |
|---|---|---|
| `TEXT` | `{title, body, summary, keyTerms, audioDescription?}` | Subject Expert + Accessibility Editor |
| `DIAGRAM` | `{kind: "mermaid", source, caption, sectionIndex}` | Mermaid Engineer |
| `MANIM` | `{kind: "manim", code, caption, sectionIndex, renderStatus: "code-only"}` | Manim Engineer |
| `VISUAL` | `{images: [...], sectionTitle}` | Imagen (legacy fallback) |
| `VIDEO` | `{videoUrl, sectionTitle}` + `metadata.captions: "WEBVTT..."` | Veo + `generateCaptions` |
| `QUIZ` | `{questions: [...]}` | Assessment Designer |
| `INTERACTIVE` | `{sectionTitle, exercises: [...]}` | Assessment Designer |

`metadata` for `TEXT` content carries `{qualityScore, revisions, outlineSection, audioUrl?}` for downstream observability.

---

## Live Tutor (`lib/ai/tutor.ts`)

Independent of the Studio pipeline but shares the same disability-aware design principle.

```ts
async function* streamTutorReply({ course, contents, learnerProfile, history, userMessage }) {
  const systemInstruction = buildSystemPrompt({ course, contents, learnerProfile });
  const stream = await genai.models.generateContentStream({
    model: GEMINI_MODEL,
    contents: [...historyContents, { role: "user", parts: [{ text: userMessage }] }],
    config: { systemInstruction },
  });
  for await (const chunk of stream) {
    if (chunk.text) yield chunk.text;
  }
}
```

The system prompt:
- Grounds the tutor in the course title + all section titles + summaries (NOT full bodies — token budget)
- Maps each declared disability to specific guidance lines (blind → no visual refs; deaf → no audio refs; etc.)
- Forces on-topic answers + honest "I don't know" over fabrication

The API route (`app/api/courses/[courseId]/tutor/route.ts`) streams chunks as SSE:

```
data: {"text": "Mit"}\n\n
data: {"text": "osis "}\n\n
data: {"text": "is..."}\n\n
data: {"done": true}\n\n
```

The chat panel (`components/courses/tutor-chat.tsx`) reads the stream incrementally, appending text to the last assistant message in state.

---

## Security layer (`lib/security/`)

A thin server-side hardening layer applied at request entry points. Not a framework — just two focused utilities.

### Rate limiter (`lib/security/rate-limit.ts`)

In-memory fixed-window token bucket. Buckets keyed by `${bucket}:${userId}`. Probabilistic cleanup on each call sweeps expired entries.

```ts
checkRateLimit(userId, { bucket, max, windowMs }): {
  success: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSec?: number;
}
```

Current limits:

| Endpoint | Bucket | Limit |
|---|---|---|
| `POST /api/courses/[id]/tutor` | `tutor` | 20 req/min/user |
| `POST /api/courses/[id]/generate` | `generate` | 3 req/hour/user |

Returns `429` with a `Retry-After` header when exceeded. Documented caveat: **not suitable for multi-instance deployments** — each Fluid Compute instance has its own bucket map. Marked for an Upstash Redis swap in the roadmap.

### Upload validation (`lib/security/upload-validation.ts`)

Magic-byte verification on uploaded files. Reads the first 4 bytes and matches against:

- PDF: `25 50 44 46` (`%PDF`)
- DOCX (zip): `50 4B 03 04` (`PK\x03\x04`)

Wired into `POST /api/upload` after the existing MIME + size checks. Returns `400` with reason if bytes don't match. Combined with the existing UUID-filename strategy in the storage put, this means an attacker can't upload `evil.exe` renamed to `evil.pdf` and bypass content-type checks.

### Security headers (`middleware.ts`)

Applied to every response by the Clerk middleware:

```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

### Tutor history hardening (`/api/courses/[id]/tutor`)

Client-submitted chat history is sanitized at the route layer:

- Max 8 turns retained (oldest dropped)
- Max 4 000 chars per turn (sliced)
- Max 20 000 chars total (turns past the budget dropped)
- Empty / whitespace-only turns rejected
- Role must be `user` or `model` (anything else dropped)

This prevents history-injection attacks that try to prime the model with fabricated assistant replies.

## Branded `Disability` type (`lib/types/disabilities.ts`)

The canonical source of truth for the 9 supported disability values. A tuple + branded union + runtime guards:

```ts
export const DISABILITIES = [
  "adhd", "dyslexia", "deaf", "hard-of-hearing", "blind",
  "low-vision", "autism", "cognitive", "motor",
] as const;
export type Disability = (typeof DISABILITIES)[number];

export function isDisability(value: unknown): value is Disability;
export function parseDisabilities(values: unknown): Disability[];
```

`parseDisabilities` is used at every entry point that reads disability data from Firestore or HTTP request bodies. Unknown strings are dropped with a `console.warn` so a corrupted profile doesn't crash the pipeline.

The Studio's local `Disability` union in `lib/ai/studio/types.ts` is a duplicate marked for retirement in the roadmap.

## Captions (`lib/ai/captions.ts`)

Auto-applied to every Veo-generated video.

```ts
async function generateCaptions(narrationText: string, durationSec: number): Promise<string> {
  // 1. Gemini splits narration into ~3s cues (~12 words max each)
  // 2. Timing is linearly distributed: per = max(duration, cueCount) / cueCount
  // 3. Emit valid WebVTT
}
```

Empty input → minimal `WEBVTT\n\n` header (no model call).
Empty cue response → single-cue fallback covering the full duration.

---

## Disability-aware viewer (`components/courses/course-viewer.tsx`)

The viewer accepts a `learnerDisabilities: string[]` prop. **The detail page** (`app/dashboard/courses/[courseId]/page.tsx`) fetches the current user's profile via `GET /api/learning-profile` in parallel with course content, then passes the array down. Effects:

When `blind` or `low-vision` is included:
- `availableTabs` excludes `"visual"` and `"diagrams"`
- `activeTab` resets to `"text"` if it was on a now-hidden tab (via `useEffect` watching `availableTabs`)
- Inline Mermaid `code` blocks in markdown still render (the structural fallback is the source code in a `<pre>`, so screen readers can still read the relationship)
- Rendered Mermaid SVGs are injected with a `<title>` element containing the diagram caption so AT announces it as the figure's accessible name
- The `audioDescription` card is always rendered when present

For deaf / hard-of-hearing: captions are always-on via the `<track default>` element in `video-player.tsx`.

### Tab keyboard navigation

The tablist supports ARIA 1.2 expectations:

- `ArrowRight` / `ArrowLeft` cycle through available tabs (wrap-around)
- `Home` / `End` jump to first / last
- Roving `tabIndex` — only the active tab is in the tab order
- Focus moves with the active tab so the new panel is reachable without further keystrokes

### Tutor focus management (`components/courses/tutor-chat.tsx`)

The slide-out chat panel:

- Captures `document.activeElement` on mount as `previousFocusRef`
- Auto-focuses the textarea so the user can start typing immediately
- Traps `Tab` / `Shift+Tab` within the panel via a `keydown` listener that detects when focus would leave and wraps to the other end
- Restores focus to `previousFocusRef` (typically the "Ask tutor" button) on unmount
- `Escape` closes the panel
- Slide-in animation + bouncing typing-indicator dots respect `prefers-reduced-motion` via `motion-reduce:animate-none`

---

## Why this design over alternatives

| Alternative | Why we didn't | What we did instead |
|---|---|---|
| Bigger prompt with all rules stacked | Generic, expensive, hallucination-prone | Decomposed into focused specialist agents |
| Vector RAG for grounding | Overkill for course-sized source corpora | Joined sources up to 60K-char cap as direct context |
| Per-domain hardcoded prompts | Doesn't generalize | Domain classifier in Subject Expert routes style |
| Always generate all visuals | Wastes cost + insults blind learners | Visual Director hard-skip + per-concept routing |
| Captions as optional toggle | Skipped by lazy users | Always on, always default |
| Tutor as RAG chatbot over content | Generic, expensive | System-prompt grounding on outline + summaries |
