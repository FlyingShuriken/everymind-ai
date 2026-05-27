# User Flows — EveryMind

A walk-through of the product from each persona's perspective, plus a complete inventory of shipped features.

---

## Personas

| Persona | Need |
|---|---|
| **Student (general)** | Convert dense material into a personalized course they can actually finish |
| **Blind student** | Course content that never assumes vision; screen-reader-friendly structure; audio descriptions where visuals are referenced |
| **Deaf student** | All video captioned; no audio-dependent instructions in tutor / text |
| **ADHD / dyslexia student** | Short chunks, frequent checkpoints, clear structure, plain words |
| **Cognitive disability student** | Simple vocabulary, repetition, inline glossary |
| **Teacher** | Generate a single course adapted to multiple student profiles |

---

## Flow 1 — First-time signup → first course

1. **Landing** (`/`) — marketing page. "Get started" CTA.
2. **Sign up** via Clerk (`/sign-up`).
3. **Onboarding** (`/onboarding`) — 4-step wizard:
   - Step 1: Role (student / teacher)
   - Step 2: Learning needs (multi-select from 9 disability types)
   - Step 3: Learning preferences (audio / visual / interactive)
   - Step 4: Accessibility settings (font size, high contrast, reduced motion, screen reader optimized)
4. On submit → POST `/api/learning-profile` → redirect to **Dashboard**.
5. **Dashboard** (`/dashboard`) — empty state with "Create a course" CTA.
6. Click → **New Course** (`/dashboard/courses/new`):
   - Choose source: topic prompt OR PDF/DOCX upload (up to 25 MB per file, multiple files supported)
   - Enter title
   - Submit → file uploads sequentially with progress, course record created (status: DRAFT), generation fired with `keepalive: true`, **immediate** redirect to course detail
7. **Course Detail** (`/dashboard/courses/[courseId]`) — `GenerationStatus` polls every 3s. Studio pipeline runs in the background (typically 2–5 min depending on output formats).
8. Status flips to `READY` → page reloads to show full Course Viewer.

---

## Flow 2 — Studying a generated course

The Course Viewer (`components/courses/course-viewer.tsx`) shows tabs that adapt to the available content AND the learner's disability profile.

### Tabs (conditional)

| Tab | Shown when | Hidden when |
|---|---|---|
| **Text** | Always | Never |
| **Visual** | Imagen images exist | Learner is blind / low-vision |
| **Diagrams** | Mermaid/Manim exist | Learner is blind / low-vision |
| **Video** | Veo videos exist | Never (captions are always on) |
| **Interactive** | Exercises exist | Never |

### Text tab
- Accordion of sections (first one open by default)
- Markdown body with **inline Mermaid diagrams** rendered client-side via `react-markdown`'s `code` override
- Math via KaTeX (`remark-math` + `rehype-katex`)
- Section audio player (when TTS narration exists)
- Audio description card (when present — for blind learners)
- Key terms glossary
- Summary card
- "Mark as complete" → `POST /api/courses/[courseId]/progress`

### Video tab
- `<video>` with always-on `<track default>` for WebVTT captions
- "CC" badge in the corner when captions are available
- AI-generated explainer per section

### Diagrams tab
- All Mermaid + Manim items grouped by section
- Mermaid renders to SVG via the `mermaid` library
- Manim shows a placeholder card with collapsible Python source (rendering pipeline deferred)

### Interactive tab
- Per-section exercises: fill-in-blank, multiple-choice, short-answer
- Hint reveal + post-submission explanation

### Quiz
- Triggered by "Take quiz" button in header
- 5–10 multiple-choice questions, one at a time
- Score + per-question explanations at the end

### Live Tutor chat (slide-out panel)
- "Ask tutor" button in header
- Streaming chat panel slides in from right
- Suggestion chips on empty state ("Explain basics of [course] again", etc.)
- Markdown rendering of replies
- Auto-scroll, ARIA log region, Enter to send, Shift+Enter newline, Escape to close
- Last 8 turns sent as history; tutor is grounded in course outline + learner disability profile

---

## Flow 3 — Blind learner experience (specific differences)

1. Onboarding: select `blind` in Learning Needs. Profile persists to Firestore.
2. Generate a course on Photosynthesis.
3. **What the Studio does differently** (vs. a sighted learner):
   - Visual Director short-circuits to `[]` — no Mermaid, no Manim, no Imagen calls made (saves 5–20s + cost per section)
   - Accessibility Editor produces an `audioDescription` field for any visual references it couldn't strip from the body
   - Subject Expert + Tutor system prompts forbid "see the diagram" / "image above" language
4. **What the viewer does differently** (now fully wired — was orphaned in the prior iteration):
   - Course detail page fetches `GET /api/learning-profile` in parallel with course data
   - `learnerDisabilities={["blind", ...]}` is passed to `<CourseViewer>`
   - Visual + Diagrams tabs are hidden entirely (even if other content types exist on the course)
   - `activeTab` resets to `"text"` if the user was on a now-hidden tab
   - Audio description cards render inside each section
   - Mermaid inline diagrams (when present in non-blind courses) inject a `<title>` element so screen readers announce the diagram's caption; on render failure the source-code `<pre>` block is exposed for screen-reader navigation
5. **Tutor chat:**
   - System prompt forbids visual language
   - Focus trap keeps Tab navigation inside the panel
   - On close, focus returns to the "Ask tutor" button (not lost to document body)
   - `motion-reduce:animate-none` honors the user's OS-level animation preference

---

## Flow 4 — Teacher creating a profile-targeted course

1. Onboarding → role = teacher.
2. Go to **Settings** (`/dashboard/settings`) — student profile CRUD.
3. Click "+ New profile":
   - Name, Description
   - Learning Needs (multi-select)
   - Learning Preferences
   - Accessibility (font size, high contrast, reduced motion, screen reader)
   - **Output Formats** — pick which media to generate (Visual / Video / Interactive)
   - Set as default
4. **New Course** form now shows a "Student profile" dropdown (default profile pre-selected).
5. Pick a profile → generate. Studio adapts content to *that profile's* needs.
6. Same source materials, different profile = different course.

---

## Flow 5 — Deleting + recovery

- **Delete** button in header (always visible, subtle red, confirms before action)
- ERROR state shows prominent "Delete this course" button + recovery message
- Hover-to-delete X on each card in the courses list
- DELETE endpoint paginates Firestore subcollection deletions (handles > 500 docs safely)

---

## Complete feature inventory

### Authentication & profiles
- Clerk-based sign in / sign up
- Edge-level Clerk middleware route protection
- 4-step onboarding wizard
- Learning profile CRUD
- Student profile CRUD (teacher mode)
- Profile-aware UI throughout

### Course lifecycle
- Topic prompt or file upload (PDF/DOCX, up to 25 MB, multi-file, dedup'd)
- UUID-filenamed uploads (path-traversal prevention)
- Source extraction (PDF page chunks via vision; DOCX via mammoth)
- Fire-and-forget generation with `keepalive: true` + `maxDuration = 300`
- 3-second polling generation status component
- Status states: DRAFT → PROCESSING → READY (or ERROR)
- DELETE with paginated subcollection cleanup
- Hover-reveal delete on list cards
- Recovery messaging on ERROR

### Studio (multi-agent pipeline)
- Curriculum Architect (Bloom's-verb outline)
- Subject-Matter Expert (domain-classified writing)
- Visual Director (per-concept medium routing)
- Mermaid Engineer (inline-renderable diagrams)
- Manim Engineer (Python code generation)
- Pedagogical Critic (5-axis rubric + revision loop)
- Fact Checker (claim verification against source)
- Accessibility Editor (structural disability rewrites)
- Assessment Designer (Bloom-mixed quiz + per-section exercises)
- Quality report (avg score, sections revised, fact-check issues)
- Audio descriptions for blind learners

### Course viewer
- Tabbed format navigation
- Disability-aware tab visibility
- Inline Mermaid diagram rendering
- Diagrams tab (Mermaid + Manim placeholder)
- KaTeX math rendering
- Per-section TTS audio player
- Audio description cards (blind)
- Key terms glossary (sidebar)
- Table of contents (sidebar)
- Progress sidebar
- Section completion tracking

### Video
- Veo 3.1 Fast generation (when `video` is in output modes)
- Auto-generated WebVTT captions on every video
- Always-on `<track default>` element
- "CC" badge indicator

### Live Tutor
- Streaming SSE chat
- Profile-aware system prompt
- Course-grounded answers (outline + summaries)
- Suggestion chips on empty state
- Markdown reply rendering
- Last-8-turn history window
- Full keyboard a11y (Enter/Shift+Enter/Escape)
- ARIA log region for screen readers

### Assessments
- 5–10 question quiz with explanations
- Per-section interactive exercises
- Retake support
- Profile-adapted phrasing

### Dashboard
- Time-of-day greeting
- 3 profile-summary cards
- Recent courses + "View all"
- Continue Learning banner
- Empty state with CTA

### Accessibility infrastructure
- Skip-nav link with working `#main-content` target on landing AND dashboard
- ARIA labels throughout
- Live regions for status changes
- Keyboard-navigable wizard with heading focus management
- Tablist arrow-key / Home / End navigation in CourseViewer (roving tabIndex)
- Tutor chat focus trap + restore-focus on close
- Mermaid SVG `<title>` element for screen reader announcement
- `motion-reduce:animate-none` on tutor slide + typing dots
- Visible focus rings on `<summary>` elements
- ESLint `jsx-a11y` rules (label-has-associated-control as error)
- axe-core dev integration

### Security
- Clerk auth on every API route + edge middleware
- Ownership checks on all course endpoints
- UUID filenames on uploads + magic-byte verification (`lib/security/upload-validation.ts`)
- SSRF allowlist in storage layer (Firebase domains only)
- `try/catch` around every `JSON.parse` in API + viewer (also `safeJsonParse` helper for new code)
- Idempotent Clerk webhook user cascade
- `sourceMaterials` stripped from course list API response
- Zod env validation at startup
- **In-memory rate limiter** — tutor 20/min/user, generate 3/hour/user, returns 429 + `Retry-After`
- **Security headers** — `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`
- **Tutor history hardening** — server caps to 8 turns × 4K chars × 20K total
- **Branded `Disability` type** — `parseDisabilities` drops corrupt values instead of crashing pipelines

### Testing
- 50 tests across 9 files (unit + component, was 37)
- Vitest + happy-dom + Testing Library
- AI agent tests with `vi.hoisted` model mocks
- GitHub Actions CI: typecheck + lint + `pnpm audit` + test on push/PR
- `.nvmrc` + `engines` for local consistency
- Dependabot weekly grouped updates

---

## Disabled / deferred

- **Podcast generation (NotebookLM)** — fully deleted (was previously retained "for future re-enablement"). UI still references it as historically disabled.
- **Manim rendering** — code is generated, rendering pipeline deferred to a sandbox integration
- **ElevenLabs voice** — currently Gemini TTS; deferred
- **Whisper transcripts** for uploaded audio sources — deferred
- **Streaming section-by-section reveal** in viewer (backend produces sequentially but UI waits for READY)
- **Cross-course memory + spaced review** — deferred
- **Multi-instance rate limiting** — current limiter is in-memory; Upstash Redis swap planned
- **Signed Firebase Storage URLs** — currently `makePublic`; signed-URL refactor planned
