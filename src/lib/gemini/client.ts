import { GoogleGenAI } from '@google/genai';
import type { RunMode } from '../types';

let cachedClient: GoogleGenAI | null = null;

export function getExecutionMode(requested?: RunMode): RunMode {
  const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  const useVertex = process.env.GOOGLE_GENAI_USE_VERTEXAI === 'true' && Boolean(process.env.GOOGLE_CLOUD_PROJECT);
  const liveAvailable = hasKey || useVertex;

  if (requested === 'mock') return 'mock';
  if (requested === 'live' && liveAvailable) return 'live';
  return liveAvailable ? 'live' : 'mock';
}

export function isLiveGeminiConfigured(): boolean {
  return getExecutionMode() === 'live';
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!isLiveGeminiConfigured()) return null;
  if (cachedClient) return cachedClient;

  if (process.env.GOOGLE_GENAI_USE_VERTEXAI === 'true' && process.env.GOOGLE_CLOUD_PROJECT) {
    cachedClient = new GoogleGenAI({
      vertexai: true,
      project: process.env.GOOGLE_CLOUD_PROJECT,
      location: process.env.GOOGLE_CLOUD_LOCATION || 'us-central1',
    });
  } else {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
    });
  }
  return cachedClient;
}

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const lower = model.toLowerCase();
  // Approximate per-1M token pricing (USD)
  let inRate = 0.1;
  let outRate = 0.4;
  if (lower.includes('2.5-pro') || lower.includes('1.5-pro')) {
    inRate = 1.25;
    outRate = 5.0;
  } else if (lower.includes('2.5-flash')) {
    inRate = 0.15;
    outRate = 0.6;
  } else if (lower.includes('2.0-flash')) {
    inRate = 0.1;
    outRate = 0.4;
  }
  const cost = (inputTokens / 1_000_000) * inRate + (outputTokens / 1_000_000) * outRate;
  return Number(cost.toFixed(6));
}
