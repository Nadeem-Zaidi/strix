import type { AppRunStart } from "@/features/apps/api/apps_api";
import { pipelinesApi } from "@/features/pipelines/api/pipelines_api";

// What owl.run(…) resolves to inside an app.
export type AppRunOutput = { text: string; data: unknown };
export type AppRunStatus = "running" | "waiting";
export type StartRun = (input: unknown, signal: AbortSignal) => Promise<AppRunStart>;

const MAX_POLL_ERRORS = 5;

const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const done = () => { clearTimeout(timer); signal.removeEventListener("abort", done); resolve(); };
  const timer = setTimeout(done, ms);
  signal.addEventListener("abort", done);
});

// The answer as a JavaScript value when the agent replied with JSON
// (with or without a ```json fence), else null.
function parseData(text: string): unknown {
  const fenced = /^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*$/i.exec(text);
  try { return JSON.parse(fenced ? fenced[1] : text); } catch { return null; }
}

// Starts a run and waits for its answer. Agent Studio runs go on in the
// background, so they're polled until they end (an approval can take hours).
export async function runToEnd(start: StartRun, input: unknown, onStatus: (s: AppRunStatus) => void, signal: AbortSignal): Promise<AppRunOutput> {
  onStatus("running");
  const first = await start(input, signal);
  const end = "run_id" in first ? await follow(first.run_id, onStatus, signal) : first;
  if (end.status !== "succeeded") throw new Error(end.error || `The run was ${end.status}`);
  const text = end.output ?? "";
  return { text, data: parseData(text) };
}

async function follow(runId: number, onStatus: (s: AppRunStatus) => void, signal: AbortSignal) {
  let shown: AppRunStatus = "running";
  let errors = 0;
  for (let wait = 1000; ; wait = Math.min(wait * 1.25, 5000)) {
    await pause(wait, signal);
    if (signal.aborted) throw new Error("The page was closed");
    const run = await pipelinesApi.getRun(runId).catch((e) => {
      if (++errors >= MAX_POLL_ERRORS) throw e;   // a short network drop is fine
      return null;
    });
    if (!run) continue;
    errors = 0;
    if (run.status !== "running" && run.status !== "waiting") return run;
    if (run.status !== shown) {
      shown = run.status;
      onStatus(shown);
    }
  }
}
