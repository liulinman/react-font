import { useEffect, useMemo, type ReactNode } from "react";
import { createSession, Session } from "./ListeningTasks";

export function ListeningTasksProvider({
  userId,
  children,
}: {
  userId?: number;
  children: ReactNode;
}) {
  const session = useMemo(() => createSession(userId), [userId]);
  useEffect(() => session.connect(), [session]);
  return <Session.Provider value={session}>{children}</Session.Provider>;
}
