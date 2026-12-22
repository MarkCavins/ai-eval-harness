import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getExecutionMode, isLiveGeminiConfigured } from '@/lib/gemini/client';

export const dynamic = 'force-dynamic';

export async function GET() {
  getDb();
  return NextResponse.json({
    ok: true,
    service: 'ai-eval-harness',
    executionMode: getExecutionMode(),
    liveGeminiConfigured: isLiveGeminiConfigured(),
    database: process.env.DATABASE_URL ? 'postgres-configured (local sqlite active)' : 'sqlite (embedded node:sqlite)',
    timestamp: new Date().toISOString(),
  });
}
