import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  serverExternalPackages: ['node:sqlite', '@google/genai'],
};

export default nextConfig;
