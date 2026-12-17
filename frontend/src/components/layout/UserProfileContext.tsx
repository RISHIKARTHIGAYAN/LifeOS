"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { UserProfile } from "@/types/auth";

const UserProfileContext = createContext<UserProfile | null>(null);

export function UserProfileProvider({
  profile,
  children,
}: {
  profile: UserProfile | null;
  children: ReactNode;
}) {
  return (
    <UserProfileContext.Provider value={profile}>{children}</UserProfileContext.Provider>
  );
}

export function useUserProfile(): UserProfile | null {
  return useContext(UserProfileContext);
}
