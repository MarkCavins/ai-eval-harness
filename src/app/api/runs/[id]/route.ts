import { NextResponse } from 'next/server';
import { getEvalRun, listHitlReviews, listRunResults } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const run = getEvalRun(id);
  if (!run) {
    return NextResponse.json({ error: 'Eval run not found' }, { status: 404 });
  }
  const baseUrl = process.env.EVAL_BASE_URL || 'http://localhost:3000';
  return NextResponse.json({
    run,
    results: listRunResults(id),
    reviews: listHitlReviews(id),
    reportUrl: `${baseUrl}/runs/${id}`,
  });
}
