import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TopBar } from '@/components/layout/TopBar';
import { AuthProvider } from '@/lib/auth/auth-context';
import { installMockAuthApi } from './helpers/mock-api';

vi.mock('next/navigation', () => ({
  usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe('TopBar permissions', () => {
  it.each([
    ['admin', true, true, true, true], ['qalead', true, true, true, true],
    ['qcadmin', true, false, true, true], ['reviewer', false, true, true, true],
    ['annotator', false, false, false, false], ['productowner', false, false, false, false],
    ['modelowner', false, false, false, false],
  ] as const)('uses server grants for %s', async (username, analysis, review, configuration, guidelines) => {
    const api = installMockAuthApi();
    await api.signIn(username);
    render(<AuthProvider><TopBar /></AuthProvider>);
    await waitFor(() => expect(screen.getByText(/mẫu/)).toBeDefined());
    expect(!!screen.queryByText('Phân tích chất lượng')).toBe(analysis);
    expect(!!screen.queryByText('Trung tâm Review')).toBe(review);
    expect(!!screen.queryByText('Cấu hình')).toBe(configuration);
    if (guidelines) fireEvent.click(screen.getByRole('button', { name: 'Cấu hình' }));
    const guidelineLink = screen.queryByRole('menuitem', { name: 'Mô hình & Guideline' });
    expect(!!guidelineLink).toBe(guidelines);
    if (guidelineLink) expect(guidelineLink.getAttribute('href')).toBe('/configuration/guidelines');
  });

  it('opens the overview menu and logs out through the API', async () => {
    const api = installMockAuthApi();
    await api.signIn('reviewer');
    render(<AuthProvider><TopBar /></AuthProvider>);
    await screen.findByText('Người kiểm tra mẫu');
    fireEvent.click(screen.getByText('Tổng quan'));
    expect(screen.getByText('Tóm tắt chất lượng')).toBeDefined();
    fireEvent.click(screen.getByText('Người kiểm tra mẫu'));
    expect(screen.queryByText('Thử nghiệm vai trò')).toBeNull();
    fireEvent.click(screen.getByText('Đăng xuất'));
    await waitFor(() => expect(screen.getByText('Khách')).toBeDefined());
    expect(api.jar.has('labelx_sessionid')).toBe(false);
  });
  it('links QA Lead to the Escalations route', async () => {
    const api = installMockAuthApi(); await api.signIn('qalead');
    render(<AuthProvider><TopBar /></AuthProvider>);
    const link = await screen.findByRole('link', { name: 'Escalations' });
    expect(link.getAttribute('href')).toBe('/escalations');
  });
  it('keeps reviewer guideline access in Configuration without exposing workflow permissions', async () => {
    const api = installMockAuthApi(); await api.signIn('reviewer');
    render(<AuthProvider><TopBar /></AuthProvider>);
    await screen.findByText('Người kiểm tra mẫu');
    const trigger = screen.getByRole('button', { name: 'Cấu hình' });
    fireEvent.click(trigger);
    expect(screen.getByRole('menuitem', { name: 'Mô hình & Guideline' })).toBeDefined();
    expect(screen.queryByRole('menuitem', { name: 'Quy trình & Phân quyền' })).toBeNull();
    const item = screen.getByRole('menuitem', { name: 'Quy tắc & Ngưỡng' });
    item.focus();
    fireEvent.keyDown(item, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Mô hình & Guideline' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes a menu on an outside pointer interaction', async () => {
    const api = installMockAuthApi(); await api.signIn('reviewer');
    render(<AuthProvider><TopBar /></AuthProvider>);
    await screen.findByText('Người kiểm tra mẫu');
    fireEvent.click(screen.getByRole('button', { name: 'Tổng quan' }));
    expect(screen.getByRole('menu')).toBeDefined();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it.each([
    ['admin', true], ['qalead', true], ['qcadmin', true], ['reviewer', true], ['annotator', true],
    ['productowner', false], ['modelowner', false],
  ] as const)('shows Hiệu chỉnh & Kiểm toán with real routes only to %s when permitted', async (username, allowed) => {
    const api = installMockAuthApi(); await api.signIn(username);
    render(<AuthProvider><TopBar /></AuthProvider>);
    await waitFor(() => expect(screen.getByText(/mẫu/)).toBeDefined());
    expect(!!screen.queryByRole('button', { name: 'Hiệu chỉnh & Kiểm toán' })).toBe(allowed);
    if (!allowed) return;
    fireEvent.click(screen.getByRole('button', { name: 'Hiệu chỉnh & Kiểm toán' }));
    const hrefs = ['Đánh giá hiệu quả', 'Ground Truth Benchmark', 'Lấy mẫu kiểm toán', 'Hiệu chỉnh']
      .map((name) => screen.getByRole('menuitem', { name: new RegExp(`^${name}`) }).getAttribute('href'));
    expect(hrefs).toEqual(['/calibration/performance', '/calibration/benchmark', '/calibration/audit-sampling', '/calibration/calibration']);
  });

  it('links Báo cáo & Phát hành and exposes the user menu items from the design', async () => {
    const api = installMockAuthApi(); await api.signIn('qalead');
    render(<AuthProvider><TopBar /></AuthProvider>);
    const link = await screen.findByRole('link', { name: 'Báo cáo & Phát hành' });
    expect(link.getAttribute('href')).toBe('/reports');
    fireEvent.click(document.querySelector('[aria-controls="nav-menu-user"]') as HTMLElement);
    expect(screen.getByRole('menuitem', { name: 'Hồ sơ' })).toBeDefined();
    expect(screen.getByRole('menuitem', { name: 'Cài đặt' })).toBeDefined();
    expect(screen.getByRole('menuitem', { name: 'Đăng xuất' })).toBeDefined();
  });
});
