import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createDataset, listDatasets } from '@/lib/db';

export const dynamic = 'force-dynamic';

const createDatasetSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(500).optional().default(''),
});

export async function GET() {
  return NextResponse.json({ datasets: listDatasets() });
}

export async function POST(req: Request) {
  try {
    const body = createDatasetSchema.parse(await req.json());
    const dataset = createDataset(body.name, body.description);
    return NextResponse.json({ dataset }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid request' },
      { status: 400 }
    );
  }
}
