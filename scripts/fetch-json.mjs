/** Bounded retries for public data APIs; permanent HTTP/JSON failures remain visible. */
export async function fetchJson(url, {
  fetchImpl = fetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  clock = Date.now, timeoutMs = 30000, maxAttempts = 3,
  deadlineAt = clock() + 120000,
} = {}) {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const remaining = deadlineAt - clock();
    if (remaining <= 0) throw Error('Source request budget exhausted');
    let retryAfter = 0;
    try {
      const r = await fetchImpl(url, {
        signal: AbortSignal.timeout(Math.min(timeoutMs, remaining)),
        headers: { 'User-Agent': 'SpaceTechRadar/1.2', Accept: 'application/json' },
      });
      if (!r.ok) {
        const e = Error('Source HTTP ' + r.status);
        e.retryable = [408, 429, 500, 502, 503, 504].includes(r.status);
        const value = r.headers.get('retry-after');
        if (value) retryAfter = /^\d+$/.test(value) ? Number(value) * 1000 : Math.max(0, Date.parse(value) - clock());
        await r.body?.cancel();
        throw e;
      }
      // Abort signal remains attached while the body is being read.
      const bytes = await r.arrayBuffer();
      if (bytes.byteLength > 16000000) throw Error('Source response too large');
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      const transient = e.retryable ?? ['AbortError', 'TimeoutError', 'TypeError'].includes(e.name);
      const wait = Math.max(retryAfter || 0, 1000 * 2 ** attempt);
      if (!transient || attempt + 1 >= maxAttempts || wait > 30000 || clock() + wait >= deadlineAt) throw e;
      console.warn(`Transient source failure; retry ${attempt + 2}/${maxAttempts} in ${wait}ms`);
      await sleep(wait);
    }
  }
}
