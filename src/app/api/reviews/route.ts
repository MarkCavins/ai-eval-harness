import { NextResponse } from 'next/server';
import { z } from 'zod';
import { listHitlReviews, listPendingHitlItems, submitHitlReview } from '@/lib/db';

export const dynamic = 'force-dynamic';

const reviewSchema = z.object({
  runId: z.string().min(1),
  resultId: z.string().nullable().optional(),
  reviewer: z.string().min(2).max(80),
  decision: z.enum(['approved', 'rejected', 'gate_override_pass', 'gate_override_fail']),
  comment: z.string().min(3).max(600),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const runId = url.searchParams.get('runId') || undefined;
  return NextResponse.json({
    reviews: listHitlReviews(runId),
    flaggedItems: listPendingHitlItems(),
  });
}

export async function POST(req: Request) {
  try {
    const body = reviewSchema.parse(await req.json());
    const outcome = submitHitlReview(body);
    return NextResponse.json(outcome, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid review submission' },
      { status: 400 }
    );
  }
}
