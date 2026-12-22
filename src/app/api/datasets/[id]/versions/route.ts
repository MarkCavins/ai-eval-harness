import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDataset, listDatasetVersions, publishDatasetVersion } from '@/lib/db';

export const dynamic = 'force-dynamic';

const publishSchema = z.object({
  version: z.string().regex(/^v?\d+\.\d+(\.\d+)?$/, 'Use semantic tag like v1.2'),
  changelog: z.string().min(3).max(400),
  actor: z.string().optional().default('web-ui'),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return NextResponse.json({ versions: listDatasetVersions(id) });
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
    const body = publishSchema.parse(await req.json());
    const versionTag = body.version.startsWith('v') ? body.version : `v${body.version}`;
    const version = publishDatasetVersion(id, versionTag, body.changelog, body.actor);
    return NextResponse.json({ version }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to publish version' },
      { status: 400 }
    );
  }
}
