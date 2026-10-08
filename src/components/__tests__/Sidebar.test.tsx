import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from '@/components/Sidebar';

vi.mock('@/store/usePageStore', () => ({
  usePageStore: () => ({ fetchPages: vi.fn(), addPage: vi.fn() }),
}));
vi.mock('@/store/useCheckinStore', () => ({
  useCheckinStore: () => ({
    currentStreak: 0,
    maxStreak: 0,
    loadCheckins: vi.fn(),
    getLastSevenDays: () => [],
  }),
}));
vi.mock('@/components/sidebar/RecentDocs', () => ({ RecentDocs: () => null }));
vi.mock('@/components/sidebar/SidebarFooter', () => ({ SidebarFooter: () => null }));
vi.mock('@/components/sidebar/SearchModal', () => ({ SearchModal: () => null }));
vi.mock('@/components/sidebar/StreakWidget', () => ({ StreakWidget: () => null }));

function renderSidebar() {
  return render(
    <MemoryRouter initialEntries={['/home']}>
      <Sidebar />
    </MemoryRouter>,
  );
}

describe('Sidebar 导航入口', () => {
  it('学习分组包含模拟考试入口，指向 /mock-exam（断头路修复）', () => {
    renderSidebar();
    const learningGroup = screen.getByText('学习').closest('div') as HTMLElement;
    const mockExamLink = within(learningGroup).getByRole('link', { name: '模拟考试' });
    expect(mockExamLink).toHaveAttribute('href', '/mock-exam');
  });

  it('学习分组六项入口齐全', () => {
    renderSidebar();
    const learningGroup = screen.getByText('学习').closest('div') as HTMLElement;
    for (const label of ['我的数据', '刷题中心', '模拟考试', '闪卡复习', '错题复盘', '学习资源']) {
      expect(within(learningGroup).getByRole('link', { name: label })).toHaveAttribute(
        'href',
        expect.stringMatching(/^\/(dashboard|practice|mock-exam|flashcard|wrong-note-summary|learning-hub)$/),
      );
    }
  });

  it('工具分组仍包含数据统计与任务看板', () => {
    renderSidebar();
    const toolGroup = screen.getByText('工具').closest('div') as HTMLElement;
    expect(within(toolGroup).getByRole('link', { name: '数据统计' })).toHaveAttribute('href', '/stats');
    expect(within(toolGroup).getByRole('link', { name: '任务看板' })).toHaveAttribute('href', '/tasks');
  });
});
