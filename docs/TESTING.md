# Testing

How the test suite is structured, what it covers, how to run it, and how to add to it.

---

## Stack

| Tool | Role |
|---|---|
| **Vitest 4** | Test runner (ESM-native, fast watch loop) |
| **happy-dom** | Lightweight DOM environment |
| **@testing-library/react** | Component rendering + queries |
| **@testing-library/user-event** | Realistic user interaction simulation |
| **@testing-library/jest-dom** | DOM-aware assertions (`toBeInTheDocument`, etc.) |
| **@vitest/coverage-v8** | Coverage reporting |

---

## Running tests

```bash
pnpm test           # watch mode (default)
pnpm test:run       # single run, exit 0/1 — used in CI
pnpm test:coverage  # full coverage report
pnpm typecheck      # tsc --noEmit (also run in CI before tests)
pnpm lint           # ESLint (also run in CI)
```

---

## Layout

```
tests/
  setup.ts                              # bootstrap (jest-dom, cleanup, env stubs)
  unit/
    parse-json.test.ts                  # AI JSON parser + safeJsonParse
    studio-utils.test.ts                # withConcurrency, joinSources
    captions.test.ts                    # WebVTT generation
    visual-director.test.ts             # routing rules
    engineers.test.ts                   # Mermaid + Manim fence stripping
    accessibility-editor.test.ts        # disability adaptation
    tutor.test.ts                       # streaming + system prompt
    disabilities.test.ts                # branded Disability type + parser
  component/
    tutor-chat.test.tsx                 # TutorChat React component
```

`vitest.config.ts`:
- `environment: "happy-dom"`
- `setupFiles: ["./tests/setup.ts"]`
- `include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"]`
- `@` alias resolved to repo root (matches `tsconfig.paths`)

---

## Test catalog (50 tests)

### `parse-json.test.ts` — 10 tests
**`parseAIJson` (5):**
- Parses plain JSON
- Strips markdown ` ```json ` fences
- Handles LaTeX-style invalid escapes (`\alpha`, `\partial`) — keeps backslashes literal
- Escapes literal newlines inside string values
- Throws on truly malformed input

**`safeJsonParse` (5):**
- Parses valid JSON
- Returns fallback for malformed JSON
- Returns fallback for null / undefined
- Returns fallback for empty string
- Preserves the typed fallback shape (same reference on failure)

### `disabilities.test.ts` — 3 tests
- `isDisability` accepts canonical values, rejects unknown strings
- `parseDisabilities` filters arrays of mixed valid + invalid + non-string entries
- Returns `[]` for non-array input

### `studio-utils.test.ts` — 5 tests
- `withConcurrency` runs all tasks and preserves order
- `withConcurrency` respects the concurrency limit (peak ≤ limit)
- `withConcurrency` handles empty task list
- `joinSources` joins with `=== SOURCE N ===` headers
- `joinSources` truncates beyond cap and appends marker

### `captions.test.ts` — 4 tests
- Empty input → minimal `WEBVTT\n\n` header (no model call)
- Emits valid WebVTT with cues and linear timing
- Falls back to single cue when model returns no cues
- Ensures minimum per-cue duration when `duration < cueCount`

### `visual-director.test.ts` — 4 tests
- Returns `[]` immediately for blind learners (no model call)
- Caps visuals at 2 per section
- Filters out `kind: "none"` entries
- Returns `[]` when model returns empty visuals

### `engineers.test.ts` — 5 tests
- Mermaid: strips ` ```mermaid ` fences
- Mermaid: strips generic ` ``` ` fences
- Mermaid: passes through unfenced output
- Manim: strips ` ```python ` fences, marks as `code-only`
- Manim: strips ` ```py ` fences

### `accessibility-editor.test.ts` — 3 tests
- Returns original content untouched when no disabilities declared (no model call)
- Calls model and returns adapted content for blind learners (with `audioDescription`)
- Supports multiple stacked disabilities (ADHD + dyslexia)

### `tutor.test.ts` — 6 tests
- Streams text chunks from the model
- Includes course title and section summaries in the system prompt
- Injects blind-specific accessibility guidance
- Falls back to friendly default when profile is null
- Converts history into Gemini `contents` format and appends user message last
- Skips chunks with no text

### `tutor-chat.test.tsx` — 5 tests (component)
- Renders course title in header heading
- Shows three suggestion chips derived from the course title
- Invokes `onClose` when close button clicked
- Invokes `onClose` on Escape key
- Renders an `aria-live` conversation log inside the complementary region

---

## Mocking pattern: `vi.hoisted` for AI client

Because `vi.mock` is hoisted to the top of the file, references inside the factory must also be hoisted. Use `vi.hoisted`:

```ts
const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));

vi.mock("@/lib/ai/vertex", () => ({
  genai: { models: { generateContent } },
  GEMINI_MODEL: "test-model",
}));

import { someAgentFunction } from "@/lib/ai/studio/agents/some-agent";

describe("some-agent", () => {
  beforeEach(() => generateContent.mockReset());
  it("does the thing", async () => {
    generateContent.mockResolvedValueOnce({ text: '{"answer": 42}' });
    const out = await someAgentFunction(...);
    expect(out.answer).toBe(42);
  });
});
```

For streaming endpoints, mock `generateContentStream` to return an async generator:

```ts
async function* fakeStream(chunks: string[]) {
  for (const c of chunks) yield { text: c };
}
generateContentStream.mockResolvedValueOnce(fakeStream(["hi ", "there"]));
```

---

## Env stubs

`tests/setup.ts` sets test-only env vars **before** any module that imports `lib/env.ts`:

```ts
process.env.GOOGLE_API_KEY ??= "test-key";
process.env.FIREBASE_STORAGE_BUCKET ??= "test-bucket";
process.env.FIREBASE_SERVICE_ACCOUNT_KEY ??= JSON.stringify({ ... });
```

Without these, `env.ts`'s Zod validation throws and every import chain fails.

---

## Auto-cleanup

Registered in `tests/setup.ts`:

```ts
import { cleanup } from "@testing-library/react";
afterEach(() => cleanup());
```

Without this, React components from previous tests stay mounted in the JSDOM, causing "multiple elements found" errors.

---

## CI (`.github/workflows/ci.yml`)

```yaml
on:
  push: { branches: [main] }
  pull_request: { branches: [main] }

concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    env:
      GOOGLE_API_KEY: test-key
      FIREBASE_STORAGE_BUCKET: test-bucket
      FIREBASE_SERVICE_ACCOUNT_KEY: '{"type":"service_account",...}'
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 10 }
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm tsc --noEmit
      - run: pnpm lint
      - run: pnpm audit --audit-level high  # continue-on-error: true
      - run: pnpm test --run
```

Concurrency-cancels superseded runs. Fails the PR on typecheck error, lint error, or test failure. `pnpm audit` runs at `audit-level: high` with `continue-on-error: true` — surfaces vulnerable deps in logs without yet gating PRs (planned to tighten).

Node version is sourced from `.nvmrc` (currently `20`). `engines` in `package.json` enforces `node >=20.0.0` + `pnpm >=10.0.0` locally too. Dependabot config (`.github/dependabot.yml`) groups updates weekly: `@types/*`, `eslint*`, `@testing-library/* + vitest`.

---

## Writing a new test

### Unit test for a Studio agent

1. Create `tests/unit/my-agent.test.ts`
2. Hoist the model mock:
   ```ts
   const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
   vi.mock("@/lib/ai/vertex", () => ({
     genai: { models: { generateContent } },
     GEMINI_MODEL: "test-model",
   }));
   ```
3. Import the agent: `import { myAgentFn } from "@/lib/ai/studio/agents/my-agent";`
4. Mock the model's response in each `it()`:
   ```ts
   generateContent.mockResolvedValueOnce({ text: JSON.stringify({ ... }) });
   ```
5. Assert the agent's output AND its hard rules (no model call when short-circuited, etc.)

### Component test

1. Create `tests/component/my-component.test.tsx`
2. Mock any side-effect deps (`sonner`, etc.) at the top
3. Use `render` from `@testing-library/react` and queries from `screen`
4. Prefer accessible queries: `getByRole`, `getByLabelText` over `getByText` when possible
5. Use `userEvent.setup()` for interactions, not `fireEvent`

---

## Coverage targets

Not enforced yet. When we want to enforce:

```ts
// vitest.config.ts
test: {
  coverage: {
    thresholds: {
      lines: 80,
      branches: 75,
      functions: 80,
      statements: 80,
    },
    exclude: ["app/**", "components/ui/**", "tests/**"],
  },
}
```

---

## Things deliberately NOT tested

- **End-to-end (Playwright)** — would require a live Firebase + Clerk + Gemini sandbox. Worth adding when we have a staging environment.
- **Direct Firestore CRUD** — would require Firebase emulator. Add when the data model stabilizes.
- **Full Studio pipeline integration** — covered piecewise by unit tests; a full integration test would call real Gemini and is expensive. Use the quality report for observability instead.
- **Visual regression** — would need Chromatic / Percy. Not yet justified.
