type EdgeRuntimeLike = { waitUntil(promise: Promise<unknown>): void };

/**
 * Mantém a função viva até `task` terminar, depois de já ter respondido ao app
 * (EdgeRuntime.waitUntil do Supabase). Fora do edge runtime, só deixa rodar.
 */
export function runInBackground(task: Promise<unknown>): void {
  const runtime = (globalThis as { EdgeRuntime?: EdgeRuntimeLike }).EdgeRuntime;
  const guarded = task.catch((err) => console.error('background task failed', err));
  if (runtime?.waitUntil) runtime.waitUntil(guarded);
}
