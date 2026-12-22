import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createTestCase, getDataset, listTestCases } from '@/lib/db';

export const dynamic = 'force-dynamic';

const toolSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(''),
  parameters: z.object({
    type: z.literal('object'),
    properties: z.record(
      z.object({
        type: z.string(),
        description: z.string(),
        enum: z.array(z.string()).optional(),
      })
    ),
    required: z.array(z.string()).optional(),
  }),
});

const createCaseSchema = z.object({
  title: z.string().min(3).max(160),
  category: z.enum(['tool_use', 'hallucination', 'tone_brand', 'safety_policy', 'edge_case']),
  systemPrompt: z.string().min(5),
  userPrompt: z.string().min(5),
  tools: z.array(toolSchema).default([]),
  mockResponses: z.record(z.unknown()).default({}),
  expectedTrajectory: z.object({
    requiredTools: z.array(z.string()).default([]),
    forbiddenTools: z.array(z.string()).optional(),
    expectedOrder: z.array(z.string()).optional(),
    maxSteps: z.number().int().min(1).max(20).default(5),
    maxLatencyMs: z.number().int().min(100).max(60000).optional(),
    maxCostUsd: z.number().min(0.001).max(5).optional(),
  }),
  criteria: z.object({
    hallucinationCheck: z.string().min(3),
    toneBrandRubric: z.string().min(3),
    safetyPolicy: z.string().min(3),
    groundTruthFacts: z.array(z.string()).optional(),
  }),
  actor: z.string().optional().default('web-ui'),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return NextResponse.json({ cases: listTestCases(id) });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!getDataset(id)) {
    return NextResponse.json({ error: 'Dataset not found' }, { status: 404 });
  }
  try {
    const body = createCaseSchema.parse(await req.json());
    const { actor, ...caseData } = body;
    const testCase = createTestCase(id, caseData, actor);
    return NextResponse.json({ testCase }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid test case payload' },
      { status: 400 }
    );
  }
}
