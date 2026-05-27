# Roadmap

What's shipped, what's deferred, and what's next.

---

## ✅ Shipped

### Foundation
- Next.js 16 App Router + React 19 + TypeScript strict
- Clerk auth + edge middleware route protection
- Firebase Firestore + Cloud Storage (Admin SDK)
- Zod-validated env at startup
- ESLint flat config with `jsx-a11y` rules elevated to errors
- GitHub Actions CI (typecheck + lint + test)

### Multi-agent Studio (`lib/ai/studio/`)
- Director orchestrator
- Curriculum Architect (Bloom's-verb outline)
- Subject-Matter Expert (domain-classified writing)
- Visual Director (per-concept medium routing, blind-aware hard rule)
- Mermaid Engineer (inline diagrams)
- Manim Engineer (code generation — render deferred)
- Pedagogical Critic (5-axis rubric + revision loop)
- Fact Checker (claim verification)
- Accessibility Editor (9-disability structural rewrites)
- Assessment Designer (Bloom-mixed quiz + per-section exercises)
- Quality report on every course

### Live Tutor
- Streaming SSE backend (`lib/ai/tutor.ts`)
- API route (`/api/courses/[courseId]/tutor`)
- Slide-out chat UI (`components/courses/tutor-chat.tsx`)
- Profile-aware system prompt
- Course-grounded answers
- Suggestion chips, markdown rendering, Escape-to-close, ARIA log

### Viewer enhancements
- Inline Mermaid diagram rendering with `<title>` element injection for screen readers
- Dedicated Diagrams tab
- Manim placeholder with collapsible source
- Audio description cards for blind learners
- Disability-aware tab filtering — `learnerDisabilities` end-to-end wired (detail page fetches profile → passes to viewer → hides Visual + Diagrams for blind / low-vision)
- KaTeX math rendering
- Section-level TTS audio player
- Tablist arrow-key / Home / End keyboard navigation
- Visible focus rings on `<summary>` elements

### Video accessibility
- Auto-generated WebVTT captions on every video
- Always-on `<track default>` element
- "CC" badge indicator
- `lib/ai/captions.ts` utility

### Tutor chat a11y
- Focus trap within slide-out panel
- Restore focus to triggering element on close
- `motion-reduce:animate-none` on slide-in + typing-indicator dots
- ARIA log region for streamed replies

### Security
- In-memory token-bucket rate limiter (`lib/security/rate-limit.ts`)
  - `/api/courses/[id]/tutor` — 20 req/min/user (with `Retry-After`)
  - `/api/courses/[id]/generate` — 3 req/hour/user
- Magic-byte file validation (`lib/security/upload-validation.ts`) — verifies PDF / DOCX-zip headers before storage put
- Security headers in middleware: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`
- Tutor history hardening: 8-turn cap, 4K char/turn cap, 20K total cap, empty-text drop

### Code quality + types
- Branded `Disability` type at `lib/types/disabilities.ts` (canonical source — replaces ad-hoc `string[]`)
- `safeJsonParse<T>(raw, fallback)` helper in `lib/ai/parse-json.ts`
- Shared `lib/file-upload.ts` validator (`FILE_UPLOAD_LIMITS`, `validateUploadFiles`)
- Legacy `lib/ai/notebooklm.ts` + `scripts/test-notebooklm.ts` deleted

### Tests + CI
- 50 tests across 9 files (unit + component, was 37)
- New: `tests/unit/disabilities.test.ts` + `safeJsonParse` suite in `parse-json.test.ts`
- Vitest + happy-dom + Testing Library
- AI agent tests with `vi.hoisted` model mocks
- GitHub Actions workflow gates `main` (typecheck + lint + `pnpm audit` + test)
- `.nvmrc`, `engines` in package.json, Dependabot weekly groups (types / eslint / testing)

---

## 🟡 Deferred (designed but not wired)

### Manim rendering
- **Status:** Manim Engineer generates Python code; stored in `MANIM` content type
- **Blocker:** Need a Python sandbox (Vercel Sandbox, Modal, Daytona)
- **Path:** Add `/api/manim/render` that spawns sandbox, runs `manim -ql scene.py`, uploads MP4 to Storage, updates content `renderStatus: "ready"`
- **UI:** swap placeholder for `<video>` once `renderStatus === "ready"`

### Streaming UI generation
- **Status:** Studio produces sections sequentially in the background; UI waits for `READY`
- **Path:** Stream outline → section 1 → section 2 to UI via SSE; viewer renders progressively. Replace generation status with live section reveal.

### ElevenLabs voices
- **Status:** Currently Gemini TTS (flat voice)
- **Path:** Voice Director agent picks voice per-section per-profile; ElevenLabs API integration; replace `lib/ai/tts.ts`

### Whisper transcripts
- **Status:** No support for audio source materials
- **Path:** Accept audio uploads; OpenAI Whisper API transcribes; transcript joins the source corpus before outline generation

---

## 🔮 Next bets (priority-ordered)

### Phase 4 — Make it a product, not a generator

1. **Live tutor with section context, not just summaries**
   - Currently tutor sees outline + summaries
   - Upgrade: tutor can request a specific section's full body on demand (RAG-light)

2. **Cross-course memory**
   - Track which concepts a learner has mastered across all their courses
   - Surface "you learned X in Biology — here's how it underpins this Chemistry concept"

3. **Spaced-review surface**
   - Dashboard widget: "Review section 3 of Photosynthesis — your retention curve says today"
   - Per-section retention model (simple exponential decay to start)

4. **Per-course profile overrides**
   - Currently profile is global
   - Allow per-course overrides ("for this dense legal doc, give me audio")

### Phase 5 — Stretch / moat

5. **Multi-source intake**
   - YouTube URL → transcript + key frames
   - Web URL → Reader API extract
   - Audio recording → Whisper
   - GitHub repo → code structure → "how this codebase works"

6. **Sign language video generation**
   - For deaf learners: ASL/BSL signing avatar
   - Long-term — depends on commercial model availability

7. **Multi-lingual + cultural adaptation**
   - User picks language at onboarding
   - Curriculum Architect adapts examples to user's cultural context

8. **Community templates**
   - A blind user creates an excellent profile + course → shareable as a template
   - Other learners with similar needs use it as a starting point

9. **Vercel Queues for the agent graph**
   - Current pipeline runs in a single 5-minute serverless invocation
   - Move to Vercel Queues for durable, retryable, observable agent execution
   - Survives function timeouts; enables proper iteration loops at scale

10. **Evaluator agent + observability**
    - Quality scores are emitted but not visualized
    - Build a per-course quality dashboard
    - Wire Braintrust or Helicone for agent tracing across the studio graph

---

## Architectural debts to retire

1. **`lib/ai/course-generator.ts`** — the legacy single-pipeline generator, still imported by the generate route for the `withConcurrency` helper. Move that helper to `lib/ai/studio/utils.ts` (already exported there too) and delete the legacy file.
2. **In-memory rate limiter** (`lib/security/rate-limit.ts`) — works for single-instance deploys; on multi-region or multi-instance Vercel Fluid Compute it will be inconsistent. Swap to `@upstash/ratelimit` + Redis when the platform scales beyond one warm instance.
3. **JSON-as-string in Firestore** — all `contentData` / `metadata` fields are stringified JSON. Works fine but loses query-ability + a `schemaVersion` field. Consider migrating to native maps if querying by `contentData` becomes needed.
4. **Studio types' duplicate `Disability` union** (`lib/ai/studio/types.ts`) — the canonical type now lives at `lib/types/disabilities.ts`. Studio's local union should re-export from there.
5. **Singleton-via-Proxy** in `vertex.ts` — keeps backward compat but obscures the fact that `genai` is lazy. Worth a one-time refactor to `getGenAI()` everywhere.
6. **File upload form duplication** — `components/courses/new-course-form.tsx` and `upload-form.tsx` still inline their own validation. The shared `lib/file-upload.ts` exists; wire both forms to it and delete the duplicate logic.
7. **Firebase Storage objects are made public** (`lib/storage.ts`) — return signed URLs with expiry instead of public URLs. Requires updating consumers that hold long-lived `url` fields in Firestore.

## Observability + ops gaps (from DevOps audit)

These are known holes worth a follow-up sprint:

- **No deploy workflow** — relying on Vercel's Git integration. Add a GitHub Actions workflow that creates preview deployments and gates production promotion.
- **No error tracking** — Studio pipeline failures only log to stdout. Wire Sentry on both server + client.
- **No coverage thresholds enforced** — `pnpm test:coverage` exists but CI doesn't fail on regression. Add `--coverage.lines 70` to CI once baseline is measured.
- **No CodeQL** — `pnpm audit` is wired but only at `audit-level: high` and `continue-on-error: true`. Tighten over time.
- **No pre-commit hooks** — Husky + lint-staged would catch typecheck/lint failures before CI burns a minute.
