import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from './api';

type AsyncState<T> = { data: T | null; loading: boolean; error: string | null };

export function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<AsyncState<T>>({ data: null, loading: true, error: null });
  const counter = useRef(0);
  const key = JSON.stringify(deps);

  const run = useCallback(async () => {
    const ticket = ++counter.current;
    setState(old => ({ data: old.data, loading: true, error: null }));
    try {
      const data = await loader();
      if (ticket === counter.current) setState({ data, loading: false, error: null });
    } catch (err) {
      if (ticket === counter.current) setState(old => ({ data: old.data, loading: false, error: errorMessage(err) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { ...state, reload: run, setData: (data: T) => setState({ data, loading: false, error: null }) };
}
