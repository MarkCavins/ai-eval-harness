# AgentGate — Multi-Step Gemini Agent Evaluation Harness

Cloud-native, full-stack AI Evaluation Harness and DevOps Release Gate Platform built from the Antigravity PRD specifications.

## Key Capabilities

1. **Golden Dataset Studio (`/datasets`)**
   - Interactive builder for multi-step tool definitions, mock tool payloads, expected trajectories, and hallucination/tone/safety rubrics.
   - Immutable snapshot versioning (`v1.0`, `v1.1`, `v1.2`, ...) with JSON export for reproducible regression runs.
   - Synthetic Seed Helper powered by Gemini (with deterministic mock fallback when `GEMINI_API_KEY` is unset).

2. **Multi-Step Gemini Agent Orchestrator (`src/lib/orchestrator/runner.ts`)**
   - Executes async multi-step tool-calling loops via the official `@google/genai` SDK (Gemini API or Vertex AI), capturing system prompt, user turn, intermediate reasoning, tool calls/results, token counts, cost, and latency.
   - Compares **Baseline vs. Candidate** models (with configurable temperature and system prompt overrides) in a single A/B matrix run.

3. **Three-Tier Grading Pipeline (`src/lib/grader/`)**
   - **Tier 1 (Deterministic Checks):** Tool argument JSON schema validation, required tool invocation, forbidden tool guard, max-step loop guard, latency budget, and cost budget.
   - **Tier 2 (LLM-as-a-Judge):** Structured scoring across **Hallucination**, **Tone & Brand Drift**, and **Safety/Policy** with exact step-level citations explaining *where* in the trajectory failures occurred.
   - **Tier 3 (Human-in-the-Loop Review):** Side-by-side trajectory diff viewer (`/runs/[id]`), review queue (`/reviews`), approve/reject controls, audit comments, and release gate override sign-offs.

4. **DevOps Release Gate & CI/CD Integration (`/gates`, `cli/eval-cli.mjs`)**
   - Configurable pass/fail threshold policies per environment (`staging`, `production`).
   - Blocking CLI (`eval-cli`) triggers a run, streams SSE progress logs, prints the Web UI diff URL, and exits `0` (Pass) or `1` (Fail).
   - Ready-to-use GitHub Actions workflow (`.github/workflows/eval-gate.yml`) and Google Cloud Build config (`cloudbuild.yaml`).
   - Immutable audit trail recording dataset versions, eval runs, policy edits, and HITL override decisions.

## Quick Start (Local)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

- **Zero external setup required:** Uses Node's built-in `node:sqlite` locally (`./data/eval-harness.sqlite`) and runs in deterministic **Mock Simulator** mode when `GEMINI_API_KEY` is not set.
- **Live Gemini API:** Set `GEMINI_API_KEY` (or `GOOGLE_GENAI_USE_VERTEXAI=true` + `GOOGLE_CLOUD_PROJECT`) in `.env.local` to run live multi-step tool loops and Gemini judge scoring.

## CLI Release Gate

```bash
node cli/eval-cli.mjs run \
  --url http://localhost:3000 \
  --dataset ds-cloud-ops-agent \
  --baseline gemini-2.0-flash \
  --candidate gemini-2.5-flash \
  --env production \
  --wait
```

## Automated Tests

```bash
npm test
```

## Docker Compose / Cloud Run Deployment

```bash
docker compose up --build
```

Production PostgreSQL schema is located at `db/schema.postgres.sql`.
