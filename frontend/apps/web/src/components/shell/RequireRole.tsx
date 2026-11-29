import type { AppRoute } from '@hydroledger/shared';
import { canAccessRoute } from '@hydroledger/shared';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useSessionStore } from '@/store/session';

interface RequireRoleProps {
  route: AppRoute;
  children: ReactNode;
}

export function RequireRole({ route, children }: RequireRoleProps) {
  const role = useSessionStore((s) => s.role);
  const walletReady = useSessionStore((s) => s.walletReady);

  if (!walletReady) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-text-2">
        Restoring session…
      </div>
    );
  }

  if (!canAccessRoute(role, route)) {
    return <Navigate to="/" replace />;
  }
  return children;
}
