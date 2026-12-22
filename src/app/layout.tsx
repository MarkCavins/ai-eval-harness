import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { Sidebar } from '@/components/Sidebar';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'AgentGate — Multi-Step Gemini Evaluation Harness',
  description:
    'Cloud-native AI Evaluation Harness & DevOps Release Gate Platform for multi-step tool-using Gemini agents.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="antialiased bg-slate-50 text-slate-900">
        <div className="min-h-screen flex">
          <Sidebar />
          <main className="flex-1 min-w-0 overflow-y-auto">
            <div className="max-w-[1360px] mx-auto px-6 lg:px-8 py-7">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
