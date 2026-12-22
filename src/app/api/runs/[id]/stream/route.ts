import { getEvalRun } from '@/lib/db';
import { getRunLogs, subscribeToRun } from '@/lib/worker/queue';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const run = getEvalRun(id);
  if (!run) {
    return new Response(JSON.stringify({ error: 'Eval run not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (payload: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // stream closed
        }
      };

      // Replay buffered logs immediately
      for (const evt of getRunLogs(id)) {
        send(evt);
      }

      if (run.status === 'completed' || run.status === 'failed') {
        send({
          runId: id,
          timestamp: run.completedAt || new Date().toISOString(),
          level: run.gateStatus === 'pass' || run.gateStatus === 'override_pass' ? 'success' : 'error',
          message: `Run already ${run.status} (gate: ${run.gateStatus.toUpperCase()}).`,
          progress: 100,
          status: run.status,
          gateStatus: run.gateStatus,
        });
        controller.close();
        return;
      }

      const unsubscribe = subscribeToRun(id, (evt) => {
        send(evt);
        if (evt.status === 'completed' || evt.status === 'failed') {
          unsubscribe();
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      });

      const keepAlive = setInterval(() => {
        const latest = getEvalRun(id);
        if (!latest || latest.status === 'completed' || latest.status === 'failed') {
          clearInterval(keepAlive);
          unsubscribe();
          try {
            controller.close();
          } catch {
            // already closed
          }
        } else {
          try {
            controller.enqueue(encoder.encode(': heartbeat\n\n'));
          } catch {
            clearInterval(keepAlive);
            unsubscribe();
          }
        }
      }, 2000);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
