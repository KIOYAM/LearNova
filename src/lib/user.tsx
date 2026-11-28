import { createContext, useContext } from 'react';
import type { User } from './types';

export const UserContext = createContext<User | null>(null);

export function useUser(): User {
  const user = useContext(UserContext);
  if (!user) throw new Error('User context is only available inside the signed-in app shell.');
  return user;
}
