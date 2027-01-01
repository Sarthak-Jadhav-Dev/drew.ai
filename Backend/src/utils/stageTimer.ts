import { writeFileSync, existsSync, readFileSync } from "fs";

interface StageEvent {
  stage: string;
  seconds: number;
  [meta: string]: string | number;
}

const events: StageEvent[] = [];
const LOG_PATH = "stage_times.json";

// Wrap a sync or async block and record how long it took.
export async function track<T>(
  stageName: string,
  fn: () => T | Promise<T>,
  meta: Record<string, string | number> = {}
): Promise<T> {
  const start = performance.now();
  try {
    return await fn();
  } finally {
    const seconds = Number(((performance.now() - start) / 1000).toFixed(2));
    events.push({ stage: stageName, seconds, ...meta });
  }
}

export function summary(): void {
  if (events.length === 0) {
    console.log("No stages were timed.");
    return;
  }
  const total = events.reduce((sum, e) => sum + e.seconds, 0);
  console.log(`\n--- stage timing (total ${total.toFixed(2)}s) ---`);
  [...events]
    .sort((a, b) => b.seconds - a.seconds)
    .forEach((e) => {
      const pct = total ? ((100 * e.seconds) / total).toFixed(1) : "0.0";
      const tag = e.pageIndex !== undefined ? ` [page ${e.pageIndex}]` : "";
      console.log(
        `${e.stage}${tag}  ${e.seconds.toFixed(2)}s  ${pct}%`
      );
    });
  const existing = existsSync(LOG_PATH)
    ? JSON.parse(readFileSync(LOG_PATH, "utf-8"))
    : [];
  existing.push({ runTotalSeconds: Number(total.toFixed(2)), events });
  writeFileSync(LOG_PATH, JSON.stringify(existing, null, 2));
  console.log(`(appended to ${LOG_PATH})`);
}
