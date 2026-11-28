import { createContext, useContext } from 'react';

export type RouterValue = {
  path: string;
  navigate: (to: string, options?: { replace?: boolean }) => void;
};

export const RouterContext = createContext<RouterValue>({ path: '/', navigate: () => {} });

export function useRouter(): RouterValue {
  return useContext(RouterContext);
}

export function segments(path: string): string[] {
  return path.split('?')[0].split('/').filter(Boolean);
}
