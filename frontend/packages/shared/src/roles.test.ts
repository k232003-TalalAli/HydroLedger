import { describe, expect, it } from 'vitest';
import { canAccessRoute, hasPermission, visibleNavRoutes } from './roles';

describe('role permissions', () => {
  it('gives citizen read-only dashboard without valves/admin/actions', () => {
    expect(canAccessRoute('citizen', 'overview')).toBe(true);
    expect(canAccessRoute('citizen', 'flow')).toBe(true);
    expect(canAccessRoute('citizen', 'alerts')).toBe(true);
    expect(canAccessRoute('citizen', 'valves')).toBe(false);
    expect(canAccessRoute('citizen', 'admin')).toBe(false);
    expect(hasPermission('citizen', 'action:alert:acknowledge')).toBe(false);
    expect(hasPermission('citizen', 'action:valve:isolate')).toBe(false);
    expect(visibleNavRoutes('citizen')).toContain('overview');
    expect(visibleNavRoutes('citizen')).not.toContain('valves');
    expect(visibleNavRoutes('citizen')).not.toContain('admin');
  });

  it('gives admin full nav including valves and admin page', () => {
    expect(canAccessRoute('admin', 'valves')).toBe(true);
    expect(canAccessRoute('admin', 'admin')).toBe(true);
    expect(hasPermission('admin', 'action:valve:isolate')).toBe(true);
    expect(hasPermission('admin', 'action:admin:configure')).toBe(true);
    expect(visibleNavRoutes('admin')).toContain('admin');
    expect(visibleNavRoutes('admin')).toContain('valves');
  });
});
