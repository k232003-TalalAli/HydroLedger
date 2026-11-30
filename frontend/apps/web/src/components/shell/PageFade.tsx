import { useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';

/** Short fade/slide on route change (150–200 ms). */
export function PageFade({ children }: { children: ReactNode }) {
  const location = useLocation();
  return (
    <div key={location.pathname} className="page-enter">
      {children}
    </div>
  );
}
