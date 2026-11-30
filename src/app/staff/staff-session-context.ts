'use client';

import { createContext, useContext } from 'react';

export type StaffSessionProfile = {
  display_name: string;
  role: 'staff' | 'system_admin';
  active: boolean;
};

export const StaffSessionContext = createContext<StaffSessionProfile | null>(null);

export function useStaffSessionProfile() {
  const profile = useContext(StaffSessionContext);
  if (!profile) throw new Error('Staff session profile is unavailable outside the verified staff workspace.');
  return profile;
}
