#!/usr/bin/env node
/**
 * eval-cli: Lightweight CI/CD Release Gate CLI wrapper for the Agent Evaluation Harness.
 *
 * Usage:
 *   node cli/eval-cli.mjs run --dataset ds-cloud-ops-agent --baseline gemini-2.0-flash --candidate gemini-2.5-flash --env production --wait
 *
 * Exit codes:
 *   0 = Release gate PASS (or override_pass)
 *   1 = Release gate FAIL (or error)
 */

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i += 1;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0] || 'help';
  const baseUrl = String(args.url || process.env.EVAL_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

  if (command !== 'run') {
    console.log(`Agent Quality Gate CLI (eval-cli)

Commands:
  run [options]   Trigger an A/B model upgrade evaluation and enforce release gate

Options:
  --url <url>           Harness API base URL (default: http://localhost:3000)
  --dataset <id>        Dataset ID (default: ds-cloud-ops-agent)
  --version <tag>       Immutable dataset snapshot tag (optional)
  --baseline <model>    Baseline Gemini model (default: gemini-2.0-flash)
  --candidate <model>   Candidate Gemini model (default: gemini-2.5-flash)
  --env <env>           Target environment: staging | production (default: staging)
  --mode <mode>         Execution mode: mock | live (optional; server auto-detects)
  --sha <sha>           Git commit SHA for audit trail (optional)
  --wait                Stream SSE logs until completion and exit 0 (pass) or 1 (fail)
`);
    process.exit(0);
  }

  const payload = {
    datasetId: String(args.dataset || 'ds-cloud-ops-agent'),
    datasetVersion: args.version ? String(args.version) : undefined,
    environment: String(args.env || 'staging'),
    mode: args.mode ? String(args.mode) : undefined,
    baselineConfig: {
      label: 'Baseline',
      model: String(args.baseline || 'gemini-2.0-flash'),
      temperature: Number(args['baseline-temp'] ?? 0.2),
    },
    candidateConfig: {
      label: 'Candidate',
      model: String(args.candidate || 'gemini-2.5-flash'),
      temperature: Number(args['candidate-temp'] ?? 0.2),
    },
    triggeredBy: String(args.actor || process.env.GITHUB_ACTOR || 'eval-cli'),
    commitSha: args.sha ? String(args.sha) : process.env.GITHUB_SHA?.slice(0, 7),
  };

  console.log(`[eval-cli] Triggering ${payload.environment.toUpperCase()} gate at ${baseUrl}`);
  console.log(`[eval-cli] Matrix: ${payload.baselineConfig.model} -> ${payload.candidateConfig.model} (dataset: ${payload.datasetId})`);

  const res = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.error(`[eval-cli] Failed to trigger run: HTTP ${res.status} ${await res.text()}`);
    process.exit(1);
  }

  const data = await res.json();
  const runId = data.run.id;
  const reportUrl = data.reportUrl || `${baseUrl}/runs/${runId}`;
  console.log(`[eval-cli] Run queued: ${runId}`);
  console.log(`[eval-cli] Web UI Diff Report: ${reportUrl}`);

  if (!args.wait) {
    process.exit(0);
  }

  // Stream SSE progress logs
  const streamRes = await fetch(`${baseUrl}/api/runs/${runId}/stream`, {
    headers: { Accept: 'text/event-stream' },
  });
  if (!streamRes.ok || !streamRes.body) {
    console.error(`[eval-cli] Failed to attach log stream: HTTP ${streamRes.status}`);
    process.exit(1);
  }

  const reader = streamRes.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith('data:')) continue;
      try {
        const evt = JSON.parse(line.slice(5).trim());
        const pct = evt.progress !== undefined ? `${String(evt.progress).padStart(3)}%` : '   ';
        console.log(`[${pct}] [${String(evt.level || 'info').toUpperCase()}] ${evt.message}`);
      } catch {
        // ignore heartbeat/malformed line
      }
    }
  }

  const finalRes = await fetch(`${baseUrl}/api/runs/${runId}`);
  const finalData = await finalRes.json();
  const gateStatus = finalData.run?.gateStatus || 'fail';
  const passed = gateStatus === 'pass' || gateStatus === 'override_pass';

  console.log('');
  console.log(`==================================================`);
  console.log(`RELEASE GATE VERDICT: ${gateStatus.toUpperCase()}`);
  console.log(`Diff Report: ${reportUrl}`);
  console.log(`==================================================`);

  process.exit(passed ? 0 : 1);
}

main().catch((err) => {
  console.error('[eval-cli] Fatal error:', err.message);
  process.exit(1);
});
