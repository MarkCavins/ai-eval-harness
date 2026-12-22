import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createEvalRun, getDataset, listEvalRuns } from '@/lib/db';
import { getExecutionMode } from '@/lib/gemini/client';
import { enqueueEvalRun } from '@/lib/worker/queue';

export const dynamic = 'force-dynamic';

const modelConfigSchema = z.object({
  label: z.string().min(1),
  model: z.string().min(1),
  temperature: z.number().min(0).max(2).default(0.2),
  systemPromptOverride: z.string().optional(),
});

const createRunSchema = z.object({
  name: z.string().min(3).max(160).optional(),
  datasetId: z.string().min(1),
  datasetVersion: z.string().optional(),
  environment: z.enum(['staging', 'production']).default('staging'),
  mode: z.enum(['live', 'mock']).optional(),
  baselineConfig: modelConfigSchema.default({
    label: 'Baseline',
    model: 'gemini-2.0-flash',
    temperature: 0.2,
  }),
  candidateConfig: modelConfigSchema.default({
    label: 'Candidate',
    model: 'gemini-2.5-flash',
    temperature: 0.2,
  }),
  triggeredBy: z.string().default('web-ui'),
  commitSha: z.string().optional(),
});

export async function GET() {
  return NextResponse.json({ runs: listEvalRuns() });
}

export async function POST(req: Request) {
  try {
    const body = createRunSchema.parse(await req.json());
    const dataset = getDataset(body.datasetId);
    if (!dataset) {
      return NextResponse.json({ error: `Dataset ${body.datasetId} not found` }, { status: 404 });
    }
    const resolvedMode = getExecutionMode(body.mode);
    const datasetVersion = body.datasetVersion || dataset.activeVersion;
    const name =
      body.name ||
      `${body.environment.toUpperCase()} Gate: ${body.baselineConfig.model} → ${body.candidateConfig.model}`;

    const run = createEvalRun({
      name,
      datasetId: body.datasetId,
      datasetVersion,
      environment: body.environment,
      mode: resolvedMode,
      baselineConfig: body.baselineConfig,
      candidateConfig: body.candidateConfig,
      triggeredBy: body.triggeredBy,
      commitSha: body.commitSha ?? null,
    });

    enqueueEvalRun(run.id);
    const baseUrl = process.env.EVAL_BASE_URL || 'http://localhost:3000';
    return NextResponse.json(
      {
        run,
        reportUrl: `${baseUrl}/runs/${run.id}`,
      },
      { status: 202 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid eval run payload' },
      { status: 400 }
    );
  }
}
