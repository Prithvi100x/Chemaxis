import { waitUntil } from "@vercel/functions";

// Keeps work running after the response is sent. On Vercel the function would
// otherwise be frozen once the response ends; on a long-running server the
// promise simply runs to completion.
export function runInBackground(task: Promise<unknown>): void {
  waitUntil(task.catch(() => {}));
}
