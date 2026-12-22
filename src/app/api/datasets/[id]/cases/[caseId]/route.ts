import { NextResponse } from 'next/server';
import { deleteTestCase } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string; caseId: string }> }
) {
  const { id, caseId } = await context.params;
  const ok = deleteTestCase(id, caseId);
  if (!ok) {
    return NextResponse.json({ error: 'Test case not found' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, caseId });
}
