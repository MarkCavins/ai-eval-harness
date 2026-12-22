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
  const versionParam = url.searchParams.get('version');
  if (versionParam) {
    const version = getDatasetVersion(id, versionParam);
    if (!version) {
      return NextResponse.json({ error: `Version ${versionParam} not found` }, { status: 404 });
    }
    return NextResponse.json({ dataset: { ...dataset, cases: version.snapshot }, selectedVersion: version });
  }
  return NextResponse.json({ dataset });
}
