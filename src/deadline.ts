import { config } from './config.js';
import { requestContext } from './context.js';
import { ApiError } from './errors.js';

type Operation = <T>(work: () => Promise<T> | T) => Promise<T>;

/**
 * Runs a tool call in a request context whose signal covers every request, wait and parser.
 * The signal aborts on client cancellation, on the operation deadline, and once the call ends,
 * so work left behind (a prefetch, for example) stops. The first two reject the operation at once.
 */
export async function withDeadline<R>(caller: AbortSignal | undefined, body: (operation: Operation, signal: AbortSignal) => Promise<R>, limitMs = config.operationMs): Promise<R> {
  const controller = new AbortController();
  const expiresAt = performance.now() + limitMs;
  const timeout = () => new ApiError(`Tool operation exceeded its ${limitMs} ms deadline. No partial result is returned; narrow the request or retry.`, undefined, undefined, 'OPERATION_TIMEOUT');
  const interrupted = () => caller?.aborted ? new ApiError('Tool operation cancelled', undefined, undefined, 'CANCELLED') : performance.now() >= expiresAt ? timeout() : undefined;
  let stop!: (error: ApiError) => void;
  const stopped = new Promise<never>((_, reject) => { stop = reject; });
  stopped.catch(() => undefined);
  const onCancel = () => { stop(new ApiError('Tool operation cancelled', undefined, undefined, 'CANCELLED')); controller.abort(); };
  const timer = setTimeout(() => { stop(timeout()); controller.abort(); }, limitMs);
  caller?.addEventListener('abort', onCancel, { once: true });
  if (caller?.aborted) onCancel();
  const operation: Operation = async (work) => {
    const early = interrupted();
    if (early) throw early;
    try {
      const result = await Promise.race([(async () => work())(), stopped]);
      const late = interrupted();
      if (late) throw late;
      return result;
    } catch (error) { throw interrupted() ?? error; }
  };
  try {
    return await requestContext.run({ signal: controller.signal, expiresAt, sources: [] }, () => body(operation, controller.signal));
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener('abort', onCancel);
    controller.abort();
  }
}
