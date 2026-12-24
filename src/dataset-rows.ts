import { Readable } from 'node:stream';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { parse } from 'csv-parse';
import type { Row } from './types.js';
import { requestContext } from './context.js';
import { ApiError, shutdownSignal } from './http.js';

const invalid = (message: string) => new ApiError(message, undefined, undefined, 'INVALID_RESPONSE');

/** Blank or repeated headers would silently overwrite values, so they are refused before any row is read. */
export function checkHeaders(headers: string[], required: readonly string[] = []): string[] {
  const names = headers.map(header => header.trim());
  if (names.some(name => !name)) throw invalid('Dataset CSV has a blank column header');
  const repeated = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
  if (repeated.length) throw invalid(`Dataset CSV has duplicate column headers: ${repeated.join(', ').slice(0, 200)}`);
  const missing = required.filter(name => !names.includes(name));
  if (missing.length) throw invalid(`Dataset CSV is missing required columns: ${missing.join(', ').slice(0, 200)}`);
  return names;
}

function checkInterrupted() {
  const context = requestContext.getStore();
  if (context?.expiresAt !== undefined && performance.now() >= context.expiresAt) throw new ApiError('CSV processing exceeded the operation deadline', undefined, undefined, 'OPERATION_TIMEOUT');
  if (shutdownSignal.aborted || context?.signal?.aborted) throw new ApiError('CSV processing cancelled', undefined, undefined, 'CANCELLED');
}

export async function* csvRows(buffer: Buffer, required: readonly string[] = []): AsyncGenerator<Row> {
  function* chunks() { for (let offset = 0; offset < buffer.length; offset += 65536) yield buffer.subarray(offset, offset + 65536); }
  let headerError: unknown;
  let headerSeen = false;
  const parser = Readable.from(chunks()).pipe(parse({
    columns: (headers: string[]) => {
      headerSeen = true;
      try { return checkHeaders(headers, required); } catch (error) { headerError = error; throw error; }
    },
    bom: true, skip_empty_lines: true, max_record_size: 1024 * 1024,
  }));
  let count = 0;
  try {
    for await (const row of parser) {
      checkInterrupted();
      // Let timers and client messages run during a long parse, so deadlines and cancellation take effect.
      if (++count % 5000 === 0) { await nextTurn(); checkInterrupted(); }
      yield row as Row;
    }
  } catch (error) { throw headerError ?? error; } finally { parser.destroy(); }
  if (required.length && !headerSeen) throw invalid('Dataset CSV is empty');
}
