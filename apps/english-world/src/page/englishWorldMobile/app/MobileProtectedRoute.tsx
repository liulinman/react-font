import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { isMobileJournal } from "@/writing/journal/mobileJournalRoute";
import { SessionNotice } from "@/contexts/SessionNotice";
import { useAuth } from "@/contexts/AuthContext";

interface MobileProtectedRouteProps {
  children: ReactNode;
}

export function MobileProtectedRoute({ children }: MobileProtectedRouteProps) {
  const { isAuthenticated, loading, accountLock, user } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div aria-busy="true" aria-label="正在加载移动应用" role="status">
        正在加载…
      </div>
    );
  }

  // Keep an unsaved journal in memory while the owner reauthenticates.
  // The journal itself unmounts its editor and suspends saving while locked.
  const lockedJournal = !!accountLock && !!user && isMobileJournal(location.pathname);
  if (!isAuthenticated && !lockedJournal) {
    return <Navigate replace state={{ from: location }} to="/login" />;
  }

  return (
    <>
      {children}
      {lockedJournal && <SessionNotice writing />}
    </>
  );
}
