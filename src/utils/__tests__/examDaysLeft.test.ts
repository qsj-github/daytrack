import { describe, it, expect, vi, afterEach } from 'vitest';
import { examDaysLeft } from '../timeUtils';

describe('examDaysLeft 备考倒计时天数计算', () => {
  afterEach(() => vi.useRealTimers());

  function setToday(iso: string) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(iso));
  }

  it('未来日期返回正数剩余天数（不含当天）', () => {
    setToday('2026-09-01T10:00:00');
    expect(examDaysLeft('2026-12-19')).toBe(109);
  });

  it('当天返回 0', () => {
    setToday('2026-12-19T08:00:00');
    expect(examDaysLeft('2026-12-19')).toBe(0);
  });

  it('已过日期返回负数', () => {
    setToday('2026-12-25T10:00:00');
    expect(examDaysLeft('2026-12-19')).toBe(-6);
  });

  it('跨年/跨月边界计算正确', () => {
    setToday('2026-11-30T10:00:00');
    expect(examDaysLeft('2027-01-01')).toBe(32);
  });
});