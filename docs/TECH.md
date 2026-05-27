# Tech Stack

A reference for every technology choice in EveryMind, why it was picked, and where it's used.

---

## Stack at a glance

| Layer | Tech | Why |
|---|---|---|
| Framework | Next.js 16 (App Router) | SSR + API routes + server actions in one runtime; Vercel-native |
| Language | TypeScript (strict) | Type safety across the agent boundary + the React tree |
| UI | React 19 + Tailwind 4 | Server Components + first-class CSS-in-config |
| Auth | Clerk | Pre-built UI + edge middleware route protection |
| DB | Firebase Firestore (Admin SDK) | Server-only; document model fits course content; no schema migrations |
| Storage | Firebase Cloud Storage | Same Firebase project; signed-URL fetching |
| AI gateway | `@google/genai` (Gemini 3 Flash) | Direct API; consolidated provider; Vertex AI compatible |
| Image gen | Imagen 3 | Photoreal/illustration where Mermaid/Manim can't express |
| Video gen | Veo 3.1 Fast | Cinematic b-roll for sections needing it |
| TTS | Gemini TTS | Section narration |
| Markdown | `react-markdown` + `remark-math` + `rehype-katex` | Composable, server-rendered, math-friendly |
| Diagrams | `mermaid` (client) | Inline-renderable, screen-reader-friendly source code fallback |
| Animation (deferred) | Manim (Python) | Programmatic math/CS animation; code generated, render pipeline TBD |
| Testing | Vitest + Testing Library + happy-dom | Fast, ESM-native, RTL-compatible |
| CI | GitHub Actions | Native; concurrency cancel; matrix-ready |
| Lint | ESLint flat config + `eslint-config-next` + `jsx-a11y` | Accessibility errors gate the PR |
| Validation | Zod (env + form schemas) | Single source of truth for runtime types |

---

## Directory map

```
app/                                # Next.js App Router
  api/
    courses/
      route.ts                      # list + create courses
      [courseId]/
        route.ts                    # GET + DELETE
        generate/route.ts           # POST: kicks off Studio pipeline
        tutor/route.ts              # POST: streaming SSE chat
        quiz/route.ts               # GET: quiz
        progress/route.ts           # GET + POST: progress
        tts/route.ts
    learning-profile/route.ts
    student-profiles/route.ts       # + [profileId]/route.ts
    upload/route.ts                 # multipart file upload
    webhooks/route.ts               # Clerk webhook
  dashboard/
    page.tsx                        # main dashboard
    courses/
      page.tsx                      # course list
      new/page.tsx                  # create form
      [courseId]/page.tsx           # course detail + viewer + tutor mount
    settings/page.tsx               # student profile CRUD
  onboarding/page.tsx
  page.tsx                          # landing
  sign-in / sign-up                 # Clerk-hosted

components/
  courses/
    course-viewer.tsx               # tabs, inline mermaid, audio descriptions
    tutor-chat.tsx                  # streaming SSE chat panel
    video-player.tsx                # captions support
    quiz.tsx
    interactive-exercises.tsx
    visual-gallery.tsx
    audio-player.tsx
    generation-status.tsx           # 3s polling
    course-card.tsx
    new-course-form.tsx
    upload-form.tsx
  layout/
    header.tsx, sidebar.tsx, footer.tsx, skip-nav.tsx, axe-dev.tsx
  onboarding/
    assessment-wizard.tsx + 4 step components
  ui/                               # primitives (button, card, checkbox, etc.)

lib/
  ai/
    studio/                         # multi-agent pipeline
      index.ts                      # produceLearningExperience()
      director.ts
      types.ts
      utils.ts                      # withConcurrency, callJsonModel, joinSources
      summarize-sources.ts          # PDF chunk summarization
      agents/
        curriculum-architect.ts
        subject-expert.ts
        visual-director.ts
        mermaid-engineer.ts
        manim-engineer.ts
        accessibility-editor.ts
        fact-checker.ts
        pedagogical-critic.ts
        assessment-designer.ts
    captions.ts                     # WebVTT generation
    tutor.ts                        # streaming tutor reply
    vertex.ts                       # Gemini client singleton
    parse-json.ts                   # LaTeX-safe AI JSON parser + safeJsonParse
    imagen.ts, veo.ts, tts.ts
    course-generator.ts             # legacy single-pipeline (retained for withConcurrency only)
  security/
    rate-limit.ts                   # in-memory token bucket
    upload-validation.ts            # magic-byte file header check
  types/
    disabilities.ts                 # canonical Disability tuple + parser
  db/                               # one file per Firestore collection
    users.ts, courses.ts, course-contents.ts,
    student-profiles.ts, learning-profiles.ts, user-progress.ts
  documents/
    extract.ts                      # PDF + DOCX extraction
  file-upload.ts                    # shared FILE_UPLOAD_LIMITS + validator
  firebase-admin.ts                 # singleton (db + bucket)
  storage.ts                        # put/get with SSRF allowlist
  env.ts                            # Zod env validation
  validators.ts                     # Zod form schemas
  constants.ts                      # disability/preference enums (UI labels)
  utils.ts                          # cn(), etc.

tests/
  setup.ts                          # jest-dom + auto-cleanup + env stubs
  unit/                             # AI agent + utility tests + types
  component/                        # React component tests

.github/
  workflows/ci.yml                  # typecheck + lint + audit + test
  dependabot.yml                    # weekly grouped updates

middleware.ts                       # Clerk edge auth + security headers
next.config.ts
vitest.config.ts
eslint.config.mjs
tsconfig.json
.nvmrc                              # 20
```

---

## Required environment variables

Validated at startup by `lib/env.ts` (Zod). Process aborts on invalid env.

```bash
# Google AI
GOOGLE_API_KEY=...                           # required
GOOGLE_GENAI_USE_VERTEXAI=true               # optional (default: true)
GOOGLE_CLOUD_LOCATION=global                 # optional
GOOGLE_CLOUD_PROJECT=...                     # required if vertexai=true
GOOGLE_APPLICATION_CREDENTIALS=...           # optional

# Firebase (server only)
FIREBASE_SERVICE_ACCOUNT_KEY={"type":"service_account",...}   # one-line JSON
FIREBASE_STORAGE_BUCKET=yourproject.firebasestorage.app

# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=...
CLERK_SECRET_KEY=...
CLERK_WEBHOOK_SECRET=...                     # for /api/webhooks
```

CI uses test-only placeholders defined in `.github/workflows/ci.yml`.

---

## Firestore collections + indexes

```
users/{userId}                              # doc ID = UUID; has clerkId field
learningProfiles/{userId}                   # doc ID = userId
studentProfiles/{profileId}                 # has userId field
courses/{courseId}                          # has creatorId, studentProfileId
courses/{courseId}/contents/{contentId}     # subcollection
courses/{courseId}/progress/{userId}_{contentId|'null'}
```

### Required composite indexes

1. `users` — `clerkId ASC`
2. `courses` — `creatorId ASC, createdAt DESC`
3. `studentProfiles` — `userId ASC, isDefault DESC, createdAt ASC`
4. `courses/{id}/progress` — `userId ASC`

---

## Data storage notes

- JSON fields (`contentData`, `metadata`, `sourceMaterials`, `performanceData`) are stored as **strings** in Firestore (consistent with how routes use `JSON.stringify` / `JSON.parse`).
- Array fields (`disabilities`, `preferences`, `outputModes`) are stored as native Firestore arrays.
- Maps (`accessibilityNeeds`) are native Firestore maps.
- Timestamps use `FieldValue.serverTimestamp()` and are returned as JS `Date` via `.toDate()`.
- All `JSON.parse` calls in API routes AND the viewer are wrapped in `try/catch` to prevent malformed-AI-output crashes.

---

## AI client (`lib/ai/vertex.ts`)

```ts
const useVertexAI = env.GOOGLE_GENAI_USE_VERTEXAI === "true";
const genai = useVertexAI
  ? new GoogleGenAI({ vertexai: true, project, location })
  : new GoogleGenAI({ apiKey });

export const GEMINI_MODEL = "gemini-3-flash-preview";
export const TTS_MODEL = "gemini-2.5-flash-tts";
export const IMAGEN_MODEL = "imagen-4.0-fast-generate-preview-06-06";
export const VEO_MODEL = "veo-3.1-fast-generate-001";
```

Singleton-via-Proxy for backward compat with existing `genai.models.generateContent` callsites.

---

## Studio model-call helpers (`lib/ai/studio/utils.ts`)

```ts
// JSON output with safe LaTeX-aware parsing
await callJsonModel<T>({ systemInstruction, userPrompt, model? });

// Plain text output
await callTextModel({ systemInstruction, userPrompt, model? });

// Bounded-concurrency task runner
await withConcurrency<T>(tasks: (() => Promise<T>)[], limit: number);

// Source joining with character cap
joinSources(sources: string[], cap = 60_000);
```

---

## Testing

- **Framework:** Vitest 4 (ESM-native, fast watch loop)
- **DOM:** happy-dom (lighter than jsdom, fully compatible)
- **Component testing:** `@testing-library/react` + `@testing-library/user-event` + `@testing-library/jest-dom`
- **Mocking pattern:** `vi.hoisted` for AI client mocks (so mocks initialize before module imports)
- **Auto-cleanup:** registered in `tests/setup.ts`
- **Env stubs:** set before any module import to satisfy Zod validation

Run:
```bash
pnpm test           # watch mode
pnpm test:run       # one-shot
pnpm test:coverage  # via @vitest/coverage-v8
```

See [`docs/TESTING.md`](./TESTING.md) for the full test catalog.

---

## CI (`.github/workflows/ci.yml`)

Triggers: push to `main`, PRs targeting `main`.

```yaml
steps:
  - checkout
  - pnpm/action-setup (v10)
  - node-version-file: .nvmrc + pnpm cache
  - pnpm install --frozen-lockfile
  - pnpm tsc --noEmit
  - pnpm lint
  - pnpm audit --audit-level high  # continue-on-error: true
  - pnpm test --run
```

Concurrency: cancels in-progress runs on the same ref.
Timeout: 15 min.

Dependabot (`.github/dependabot.yml`) runs weekly with grouped PRs: `@types/*`, `eslint*`, `@testing-library/* + vitest`, plus GitHub Actions updates.

Local enforcement: `engines` field in `package.json` requires `node >=20.0.0` + `pnpm >=10.0.0`. `.nvmrc` pins Node 20 for `nvm use`.

---

## Build + deploy

Currently deployed via Vercel (Next.js native runtime, Fluid Compute).

`maxDuration = 300` on `/api/courses/[courseId]/generate/route.ts` keeps the Studio pipeline alive long enough for video generation (Veo can take 3–5 min per section).

The pipeline is fire-and-forget from the client (`keepalive: true`), so the browser doesn't block. Server function runs to completion regardless of client disconnect.

---

## Performance notes

- **Concurrency:** Studio runs up to 5 sections in parallel via `withConcurrency`. Imagen 2 at a time. Veo 1 at a time (expensive).
- **Source joining cap:** 60K chars to keep prompts under Gemini limits and reduce latency.
- **Hard short-circuits:** Visual Director and Accessibility Editor both skip the model call entirely when no work is needed (blind learners; no declared disabilities).
- **Streaming:** Tutor uses `generateContentStream` so first token arrives in <1s.
- **Caption generation:** runs on text (not the audio file), so it's fast — single Gemini call per video.

---

## Security posture

- **Auth**: Clerk middleware protects all routes except `/`, `/sign-in*`, `/sign-up*`, `/api/webhooks/*`
- **Authz**: every API route does ownership checks (course.creatorId === user.id)
- **File upload**: MIME check + 25MB size cap + magic-byte verification (`lib/security/upload-validation.ts`) + UUID filename (no path traversal)
- **Rate limiting** (`lib/security/rate-limit.ts`): tutor 20/min/user, generate 3/hour/user — in-memory, single-instance-only caveat
- **Response headers** (middleware): `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- **Tutor history sanitization**: 8 turns, 4K chars/turn, 20K total, role + text validation
- **Webhook signatures**: Clerk webhooks verified via Svix before any user mutation
- **Env validation**: Zod schema parses `process.env` at startup; missing keys abort the process
- **No client-side Firebase**: Firestore + Storage are server-only via Admin SDK
- **Dependency audit**: `pnpm audit --audit-level high` in CI (continue-on-error during baseline period)

## Disabled / removed dependencies

- `@prisma/client` (was on Prisma + Postgres; migrated to Firestore)
- `@vercel/blob` (replaced by Firebase Storage)
- NotebookLM podcast generation (UI + API disabled; code retained)
