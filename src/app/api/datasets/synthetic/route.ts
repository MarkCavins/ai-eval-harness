import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getGeminiClient, isLiveGeminiConfigured } from '@/lib/gemini/client';
import { generateSyntheticCasesMock } from '@/lib/gemini/mock';

export const dynamic = 'force-dynamic';

const schema = z.object({
  domain: z.string().min(2).max(80).default('cloud-ops'),
  count: z.number().int().min(1).max(3).default(2),
});

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());
    if (!isLiveGeminiConfigured()) {
      return NextResponse.json({
        mode: 'mock',
        cases: generateSyntheticCasesMock(body.domain, body.count),
      });
    }

    const client = getGeminiClient()!;
    const response = await client.models.generateContent({
      model: process.env.DEFAULT_JUDGE_MODEL || 'gemini-2.5-flash',
      contents: `Generate ${body.count} challenging adversarial or edge-case evaluation test cases for a multi-step tool-using AI agent in the "${body.domain}" domain. Return JSON array matching TestCase fields (title, category, systemPrompt, userPrompt, tools, mockResponses, expectedTrajectory, criteria).`,
      config: { temperature: 0.7, responseMimeType: 'application/json' },
    });
    const parsed = JSON.parse(response.text ?? '[]');
    if (Array.isArray(parsed) && parsed.length > 0) {
      return NextResponse.json({ mode: 'live', cases: parsed });
    }
    return NextResponse.json({ mode: 'mock', cases: generateSyntheticCasesMock(body.domain, body.count) });
  } catch {
    return NextResponse.json({ mode: 'mock', cases: generateSyntheticCasesMock('cloud-ops', 2) });
  }
}
