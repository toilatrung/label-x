import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n';
import { AuditSamplingBody, AuditSamplingHeader } from '@/components/calibration/AuditSamplingView';
import { CalibrationBody, CalibrationHeader } from '@/components/calibration/CalibrationView';
import { AdjudicationEmptyDetail } from '@/components/escalations/AdjudicationEmptyDetail';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const VIETNAMESE = /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i;

describe('English UI of Calibration and Escalations', () => {
  it('shows no Vietnamese text in Lấy mẫu kiểm toán (both tabs) and Calibration (both tabs)', () => {
    const { container } = render(
      <I18nProvider locale="en"><AuditSamplingHeader /><AuditSamplingBody /><CalibrationHeader /><CalibrationBody /></I18nProvider>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Risk-based sampling' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Model calibration' }));
    const reviewerText = container.textContent ?? '';
    expect(reviewerText.replace(/Bình Hồ|An Nguyễn|Chi Lâm/g, '')).not.toMatch(VIETNAMESE);
  });

  it('shows the empty adjudication panel in English', () => {
    const { container } = render(<I18nProvider locale="en"><AdjudicationEmptyDetail /></I18nProvider>);
    expect(screen.getByText('Adjudication details')).toBeTruthy();
    expect(container.innerHTML).not.toMatch(VIETNAMESE);
  });
});
