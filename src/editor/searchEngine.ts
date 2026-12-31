export interface SearchOptions {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
}

export interface MatchRange {
  from: number;
  to: number;
}

export interface CompiledSearch {
  regex: RegExp | null;
  error: string | null;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isPotentiallyCatastrophicRegex(pattern: string): boolean {
  // Flags common nested quantifier structures like (a+)+, (a*)*, (a|aa)+, (.+){2,}
  return /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\s*(?:[+*]|\{\d+,\s*\d*\})/.test(pattern);
}

export function compileSearchPattern(opts: SearchOptions): CompiledSearch {
  if (!opts.query) {
    return { regex: null, error: null };
  }
  if (opts.regex && opts.query.length > 512) {
    return { regex: null, error: 'Regex pattern exceeds 512 character safety limit' };
  }
  if (opts.regex && isPotentiallyCatastrophicRegex(opts.query)) {
    return {
      regex: null,
      error: 'Unsafe nested quantifier pattern blocked to prevent editor freeze',
    };
  }
  const source = opts.regex ? opts.query : escapeRegExp(opts.query);
  const wrapped = opts.wholeWord ? `\\b(?:${source})\\b` : source;
  const flags = opts.caseSensitive ? 'g' : 'gi';
  try {
    return { regex: new RegExp(wrapped, flags), error: null };
  } catch (err) {
    return {
      regex: null,
      error: err instanceof Error ? err.message : 'Invalid regular expression',
    };
  }
}

export interface CancellableMatchCount {
  total: number;
  currentIndex: number; // 1-based, 0 if no match
  capped: boolean;
  cancelled: boolean;
  error: string | null;
}

const MAX_MATCH_COUNT = 25000;
const CHUNK_CHARS = 180_000;
const MAX_SEARCH_MS = 450;

/**
 * Cooperative chunked, abortable match counter.
 * Cancels immediately when the user types a new query, exceeds the time budget,
 * or closes Find — preventing regex/search work from freezing large files.
 */
export async function countMatchesCancellable(
  text: string,
  opts: SearchOptions,
  selectionFrom: number,
  selectionTo: number,
  signal: AbortSignal
): Promise<CancellableMatchCount> {
  if (!opts.query) {
    return { total: 0, currentIndex: 0, capped: false, cancelled: false, error: null };
  }
  const compiled = compileSearchPattern(opts);
  if (compiled.error || !compiled.regex) {
    return { total: 0, currentIndex: 0, capped: false, cancelled: false, error: compiled.error };
  }

  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsed = () =>
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;

  // For modest documents, run synchronously in one pass
  if (text.length <= CHUNK_CHARS) {
    const re = new RegExp(compiled.regex.source, compiled.regex.flags);
    let total = 0;
    let currentIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      total++;
      if (currentIndex === 0 && m.index === selectionFrom && m.index + m[0].length === selectionTo) {
        currentIndex = total;
      }
      if (total >= MAX_MATCH_COUNT || elapsed() > MAX_SEARCH_MS) {
        return { total, currentIndex, capped: true, cancelled: false, error: null };
      }
      if (m[0].length === 0) re.lastIndex++;
    }
    return { total, currentIndex, capped: false, cancelled: false, error: null };
  }

  // Large documents: yield to the event loop between line-aligned slices
  let offset = 0;
  let total = 0;
  let currentIndex = 0;
  let capped = false;

  while (offset < text.length) {
    if (signal.aborted) {
      return { total: 0, currentIndex: 0, capped: false, cancelled: true, error: null };
    }
    if (elapsed() > MAX_SEARCH_MS) {
      capped = true;
      break;
    }
    let end = Math.min(offset + CHUNK_CHARS, text.length);
    if (end < text.length) {
      const nextNewline = text.indexOf('\n', end);
      end = nextNewline === -1 ? text.length : nextNewline + 1;
    }

    const slice = text.slice(offset, end);
    const re = new RegExp(compiled.regex.source, compiled.regex.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(slice)) !== null) {
      total++;
      const absFrom = offset + m.index;
      const absTo = absFrom + m[0].length;
      if (currentIndex === 0 && absFrom === selectionFrom && absTo === selectionTo) {
        currentIndex = total;
      }
      if (total >= MAX_MATCH_COUNT || elapsed() > MAX_SEARCH_MS) {
        capped = true;
        break;
      }
      if (m[0].length === 0) re.lastIndex++;
    }

    if (capped) break;
    offset = end;

    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  if (signal.aborted) {
    return { total: 0, currentIndex: 0, capped: false, cancelled: true, error: null };
  }

  return { total, currentIndex, capped, cancelled: false, error: null };
}
