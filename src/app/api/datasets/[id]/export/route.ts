import { NextResponse } from 'next/server';
import { getDataset, getDatasetVersion } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const dataset = getDataset(id);
  if (!dataset) {
    return NextResponse.json({ error: 'Dataset not found' }, { status: 404 });
  }
  const url = new URL(req.url);
  const versionParam = url.searchParams.get('version') || dataset.activeVersion;
  const version = getDatasetVersion(id, versionParam);
  const payload = {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    dataset: {
      id: dataset.id,
      name: dataset.name,
      description: dataset.description,
      version: version?.version ?? dataset.activeVersion,
      isImmutable: version?.isImmutable ?? false,
      changelog: version?.changelog ?? 'Current working draft',
    },
    cases: version ? version.snapshot : dataset.cases,
  };
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${dataset.id}-${payload.dataset.version}.json"`,
    },
  });
}
