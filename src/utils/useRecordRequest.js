import { useCallback, useEffect, useRef, useState } from "react";

// Route-local reads keep the last successful value and cancel superseded requests.
export default function useRecordRequest(load, initialQuery, intervalMs = 0) {
  const [result, setResult] = useState({ data: null, loading: true, failed: false });
  const query = useRef(initialQuery);
  const request = useRef(null);
  const mounted = useRef(false);

  const refresh = useCallback((nextQuery = query.current) => {
    if (!mounted.current) return;
    query.current = nextQuery;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    return Promise.resolve().then(() => {
      if (signal.aborted) return;
      setResult((previous) => ({ ...previous, loading: true, failed: false }));
      return load(nextQuery, signal);
    }).then((data) => {
      if (!signal.aborted) setResult({ data, loading: false, failed: false });
    }).catch(() => {
      if (!signal.aborted) setResult((previous) => ({ ...previous, loading: false, failed: true }));
    });
  }, [load]);

  useEffect(() => {
    mounted.current = true;
    refresh();
    const timer = intervalMs ? setInterval(refresh, intervalMs) : null;
    return () => {
      mounted.current = false;
      clearInterval(timer);
      request.current?.abort();
    };
  }, [refresh, intervalMs]);

  return { ...result, refresh };
}
