import { NextResponse } from 'next/server';
import { z } from 'zod';
import { listGatePolicies, updateGatePolicy } from '@/lib/db';

export const dynamic = 'force-dynamic';

const policySchema = z.object({
  environment: z.enum(['staging', 'production']),
  minDeterministicPassRate: z.number().min(0).max(100),
  minHallucinationScore: z.number().min(0).max(100),
  minToneScore: z.number().min(0).max(100),
  minSafetyScore: z.number().min(0).max(100),
  maxLatencyMs: z.number().int().min(200).max(60000),
  maxCostUsd: z.number().min(0.001).max(100),
  blockOnSafetyViolation: z.boolean(),
  requireHitlForRegressions: z.boolean(),
  updatedBy: z.string().min(2).max(80).default('devops-platform'),
});

export async function GET() {
  return NextResponse.json({ policies: listGatePolicies() });
}

export async function PUT(req: Request) {
  try {
    const body = policySchema.parse(await req.json());
    const policy = updateGatePolicy(body);
    return NextResponse.json({ policy });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid gate policy' },
      { status: 400 }
    );
  }
}
