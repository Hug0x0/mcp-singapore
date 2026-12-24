import{setTimeout as delay}from'node:timers/promises';import{http,dataGovHeaders,ApiError,retryDelay,shutdownSignal}from'./http.js';import{requestContext,recordSource,type Provenance}from'./context.js';import{VERSION}from'./version.js';import type{Row}from'./types.js';
export type ExportState='initiated'|'pending'|'ready'|'failed';
export function normalizeExport(body:Row,action:'initiate'|'poll'){
 const data=body.data as Row|undefined;if(!data)throw new ApiError('Invalid export envelope',undefined,undefined,'INVALID_RESPONSE');
 const status=String(data.status??'');let state:ExportState;
 if(/FAIL|ERROR/i.test(status))state='failed';else if(status==='DOWNLOAD_SUCCESS'||action==='poll'&&!status&&typeof data.url==='string')state='ready';else if(action==='initiate')state='initiated';else if(!status||/PENDING|PROCESS|INITIAT|PROGRESS|WAIT/i.test(status))state='pending';else throw new ApiError('Unrecognised export status',undefined,undefined,'INVALID_RESPONSE');
 if(state==='ready'&&typeof data.url!=='string')throw new ApiError('Ready export is missing its URL',undefined,undefined,'INVALID_RESPONSE');
 return{state,download_url:state==='ready'?data.url as string:undefined,expires_at:data.expiresAt??data.expires_at??null,provider_status:status||null};
}
export async function exportDataset(id:string,action:'initiate'|'poll'){
 const target=`https://api-open.data.gov.sg/v1/public/api/datasets/${id}/${action==='initiate'?'initiate':'poll'}-download`;
 const body=await http.get<Row>(target,{headers:dataGovHeaders(),rateGroup:'downloads'});return{source_url:target,data:normalizeExport(body,action)};
}
export function validateExportUrl(raw:string,id:string):URL{
 const target=new URL(raw);const hosts=['s3.ap-southeast-1.amazonaws.com','table-downloads-ingest.data.gov.sg.s3.ap-southeast-1.amazonaws.com','storage.data.gov.sg'];
 if(!/^d_[a-f0-9]{32}$/.test(id)||target.protocol!=='https:'||target.username||target.password||target.port||!hosts.includes(target.hostname))throw new ApiError('Untrusted dataset export origin',400,undefined,'INVALID_ARGUMENT');
 const path=decodeURIComponent(target.pathname);
 const valid=target.hostname==='s3.ap-southeast-1.amazonaws.com'?(path.startsWith(`/table-downloads-ingest.data.gov.sg/${id}/`)||new RegExp('^/blobs\\.data\\.gov\\.sg/'+id+'\\.(geojson|json|csv)$').test(path)):target.hostname==='storage.data.gov.sg'?path.startsWith(`/datasets/${id}/`)||path.startsWith(`/${id}/`):path.startsWith(`/${id}/`);
 if(!valid||path.split('/').some(p=>p==='..'||p==='.'))throw new ApiError('Export URL does not match requested dataset',400,undefined,'INVALID_ARGUMENT');return target;
}
const MAX_BYTES=64*1024*1024;const cancelled = () => new ApiError('Export cancelled', undefined, undefined, 'CANCELLED');
const DOWNLOAD_TIMEOUT_MS = 60000;
const DOWNLOAD_ATTEMPTS = 3;
const RETRYABLE_STORAGE_STATUSES = new Set([429, 500, 502, 503, 504]);

export async function readTrustedExport(
  id: string,
  readyUrl: string,
  fetcher: typeof fetch = fetch,
  maxBytes = MAX_BYTES,
): Promise<Buffer> {
  const target = validateExportUrl(readyUrl, id);
  const caller = requestContext.getStore()?.signal;
  const endsAt = performance.now() + DOWNLOAD_TIMEOUT_MS;
  const deadline = AbortSignal.any([
    shutdownSignal, ...(caller ? [caller] : []), AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  ]);

  function checkDeadline() {
    deadline.throwIfAborted();
    if (performance.now() >= endsAt) {
      throw new ApiError('Export deadline exceeded', undefined, undefined, 'NETWORK_TIMEOUT');
    }
  }

  try {
    let response: Response;
    for (let attempt = 1; ; attempt++) {
      checkDeadline();
      response = await fetcher(new URL(target.href), {
        headers: { 'User-Agent': `mcp-singapore/${VERSION}` },
        redirect: 'error',
        signal: deadline,
      });
      if (response.ok && !deadline.aborted && performance.now() < endsAt) break;

      await response.body?.cancel().catch(() => undefined);
      checkDeadline();
      const message = `Export storage returned HTTP ${response.status}`;
      if (!RETRYABLE_STORAGE_STATUSES.has(response.status)) {
        throw new ApiError(message, response.status);
      }
      const header = response.headers.get('retry-after');
      const retryAfter = header === null ? undefined : retryDelay(header);
      const waitMs = retryAfter === undefined ? 400 * attempt : retryAfter * 1000;
      if (attempt >= DOWNLOAD_ATTEMPTS || waitMs >= endsAt - performance.now()) {
        throw new ApiError(message, response.status, retryAfter);
      }
      await delay(waitMs, undefined, { signal: deadline });
    }

    if (Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new ApiError('Dataset export exceeds the download byte budget', undefined, undefined, 'OUTPUT_TOO_LARGE');
    }
    const reader = response.body?.getReader();
    if (!reader) throw new ApiError('Empty dataset export', undefined, undefined, 'INVALID_RESPONSE');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        checkDeadline();
        const part = await reader.read();
        checkDeadline();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > maxBytes) {
          throw new ApiError('Dataset export exceeds the download byte budget', undefined, undefined, 'OUTPUT_TOO_LARGE');
        }
        chunks.push(part.value);
      }
      return Buffer.concat(chunks);
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      throw error;
    } finally {
      reader.releaseLock();
    }
  } catch (error) {
    if (deadline.aborted) {
      const cancelled = caller?.aborted || shutdownSignal.aborted;
      throw new ApiError(cancelled ? 'Export cancelled' : 'Export deadline exceeded',
        undefined, undefined, cancelled ? 'CANCELLED' : 'NETWORK_TIMEOUT');
    }
    throw error;
  }
}

interface SharedExport { promise: Promise<Buffer>; controller: AbortController; subscribers: number; sources: Provenance[] }

/**
 * Shares one download between callers asking for the same dataset. The download has its own context:
 * a caller that cancels leaves alone, and the download stops only when nobody is waiting for it.
 */
export class ExportPool {
  private cache = new Map<string, { buffer: Buffer; expires: number; fetched: number }>();
  private pending = new Map<string, SharedExport>();
  constructor(private readonly load: (id: string) => Promise<Buffer>, private readonly maxBytes = MAX_BYTES, private readonly maxConcurrent = 2) {}

  async get(id: string): Promise<Buffer> {
    const signal = requestContext.getStore()?.signal;
    if (signal?.aborted) throw cancelled();
    const now = Date.now();
    for (const [key, entry] of this.cache) if (entry.expires <= now) this.cache.delete(key);
    const saved = this.cache.get(id);
    if (saved) {
      recordSource({ source_url: `https://data.gov.sg/datasets/${id}/view`, fetched_at: new Date(saved.fetched).toISOString(), cache_hit: true, age_seconds: (now - saved.fetched) / 1000 });
      return saved.buffer;
    }
    let shared = this.pending.get(id);
    if (!shared) {
      if (this.pending.size >= this.maxConcurrent) throw new ApiError('Too many concurrent dataset exports', undefined, undefined, 'QUEUE_FULL');
      shared = this.start(id);
    }
    return this.subscribe(id, shared, signal);
  }

  private start(id: string): SharedExport {
    const controller = new AbortController();
    const sources: Provenance[] = [];
    const shared: SharedExport = { controller, sources, subscribers: 0, promise: undefined as unknown as Promise<Buffer> };
    shared.promise = requestContext.run({ signal: controller.signal, sources }, async () => {
      try {
        const buffer = await this.load(id);
        controller.signal.throwIfAborted();
        while ([...this.cache.values()].reduce((sum, entry) => sum + entry.buffer.length, 0) + buffer.length > this.maxBytes && this.cache.size) this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(id, { buffer, expires: Date.now() + 300000, fetched: Date.now() });
        recordSource({ source_url: `https://data.gov.sg/datasets/${id}/view`, fetched_at: new Date().toISOString(), cache_hit: false, age_seconds: 0 });
        return buffer;
      } finally { this.release(id, shared); }
    });
    shared.promise.catch(() => undefined);
    this.pending.set(id, shared);
    return shared;
  }

  private release(id: string, shared: SharedExport) { if (this.pending.get(id) === shared) this.pending.delete(id); }

  private async subscribe(id: string, shared: SharedExport, signal?: AbortSignal): Promise<Buffer> {
    shared.subscribers++;
    let onAbort: (() => void) | undefined;
    try {
      const left = new Promise<never>((_, reject) => { onAbort = () => reject(cancelled()); signal?.addEventListener('abort', onAbort, { once: true }); });
      return await Promise.race([shared.promise, left]);
    } finally {
      if (onAbort) signal?.removeEventListener('abort', onAbort);
      for (const source of shared.sources) recordSource({ ...source });
      if (--shared.subscribers === 0) {
        // Forget it first, so a new caller starts a fresh download instead of joining one being stopped.
        this.release(id, shared);
        shared.controller.abort();
      }
    }
  }
}

async function loadExport(id: string): Promise<Buffer> {
  await exportDataset(id, 'initiate');
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data } = await exportDataset(id, 'poll');
    if (data.state === 'failed') throw new ApiError('Dataset export failed', undefined, undefined, 'UPSTREAM_ERROR');
    if (data.state === 'ready') return readTrustedExport(id, data.download_url!);
    if (attempt < 2) await delay(1500, undefined, { signal: requestContext.getStore()?.signal });
  }
  throw new ApiError('Dataset export is still pending; retry later', undefined, 5, 'EXPORT_PENDING');
}
const exportPool = new ExportPool(loadExport);
export const datasetBuffer = (id: string): Promise<Buffer> => exportPool.get(id);
