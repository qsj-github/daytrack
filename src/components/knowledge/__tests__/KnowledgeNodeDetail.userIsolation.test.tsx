/**
 * 跨账号数据隔离回归 — 知识点详情"重做本知识点错题"
 *
 * 背景：该功能取 db.practiceRecords.where('questionId').anyOf(ids) 时未按 userId
 * 过滤。同一浏览器切换账号后（多账号在本项目是受支持场景：weakPlans id 带
 * `userId:` 前缀、登录时有 localDataMerge 合并流程），新账号会看到上一账号在
 * 该知识点的错题，并据此发起错题练习会话。
 *
 * 断言：当前登录用户为 userB 时，"重做本知识点错题"的数量只应包含 userB 的记录。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// 题目数据模块按需 mock：固定题目 id，避免依赖题库异步加载
vi.mock('@/data/questions', () => {
  const makeQ = (id: string) => ({
    id,
    type: 'choice',
    question: `题目 ${id}`,
    options: ['A. 1', 'B. 2'],
    answer: 'A',
    explanation: '',
    source: 'textbook',
    subject: '数据结构',
    chapter: '1.1',
    difficulty: 'medium',
  });
  return {
    getQuestionById: (id: string) => makeQ(id),
    getTextbookQuestions: () => [makeQ('q-A'), makeQ('q-B')],
  };
});

const { KnowledgeNodeDetail } = await import('../KnowledgeNodeDetail');
const { db } = await import('@/lib/db');
const { useAuthStore } = await import('@/store/useAuthStore');

import type { KnowledgeNode, PracticeRecord, User } from '@/types';

const node = {
  id: 'ds-test-node',
  label: '测试知识点',
  subject: '数据结构',
  chapter: '1.1',
  relatedQuestions: ['q-A', 'q-B'],
} as unknown as KnowledgeNode;

function makeRecord(id: string, userId: string, questionId: string): PracticeRecord {
  return {
    id,
    questionId,
    userId,
    userAnswer: 'B',
    correctAnswer: 'A',
    isCorrect: false,
    subject: '数据结构',
    chapter: '1.1',
    answeredAt: 1000,
    reviewedCount: 0,
    lastReviewedAt: 1000,
    syncStatus: 'pending',
  } as PracticeRecord;
}

describe('KnowledgeNodeDetail 跨账号错题隔离', () => {
  beforeEach(async () => {
    cleanup();
    await db.practiceRecords.clear();
    // 同一浏览器上两个账号各自的错题（不同题目，避免 recMap 按 questionId 去重掩盖问题）
    await db.practiceRecords.bulkAdd([
      makeRecord('rec-a', 'userA', 'q-A'),
      makeRecord('rec-b', 'userB', 'q-B'),
    ]);
    useAuthStore.setState({
      currentUser: { id: 'userB', username: 'userB' } as unknown as User,
      isAuthenticated: true,
    });
  });

  it('只统计当前登录用户的错题，不泄露其他账号记录', async () => {
    render(
      <MemoryRouter>
        <KnowledgeNodeDetail node={node} allNodes={[node]} onClose={() => {}} />
      </MemoryRouter>,
    );

    // 等待 IndexedDB 查询完成并渲染
    const btn = await screen.findByText(/重做本知识点错题/);
    // userB 只有 1 条错题；若未按 userId 过滤会显示 2
    expect(btn.textContent).toContain('1题');
    expect(btn.textContent).not.toContain('2题');
  });
});