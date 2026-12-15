import { useAuth } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect } from "react";
import { getMe, setTokenGetter } from "./api";

/** Hands Clerk's session token to `api.ts`; rendered once inside `ClerkProvider`, before the routes. */
export function ClerkTokenBridge() {
  const { getToken } = useAuth();
  useLayoutEffect(() => {
    setTokenGetter(() => getToken());
  }, [getToken]);
  return null;
}

export function meKey(userId: string | null | undefined) {
  return ["me", userId ?? null] as const;
}

/** The signed-in account's name and whether it has agreed to the publishing rules; idle when signed out. */
export function useMe() {
  const { isSignedIn, userId } = useAuth();
  return useQuery({ queryKey: meKey(userId), queryFn: getMe, enabled: !!isSignedIn, staleTime: 60_000 });
}
