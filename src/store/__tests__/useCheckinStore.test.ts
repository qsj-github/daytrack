/**
 * 手动签到与同日幂等回归测试。
 *
 * 背景：checkin(userId) 此前无任何 UI 调用（唯一签到路径是刷题 autoCheckin），
 * 不刷题无法签到。修复后侧边栏 StreakWidget 提供手动打卡入口；需保证
 * 手动签到与刷题 autoCheckin 同日互不重复建行、计数正确累加。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { useCheckinStore } from '../useCheckinStore';
import { db } from '../../lib/db';
import { useAuthStore } from '../useAuthStore';
import type { User } from '../../types';

function login(userId = 'u1'): void {
  useAuthStore.setState({ isAuthenticated: true, currentUser: { id: userId } as unknown as User });
}

beforeEach(async () => {
  await db.checkins.clear();
  localStorage.clear();
  useCheckinStore.setState({ checkins: new Map(), currentStreak: 0, maxStreak: 0 });
  login();
});

describe('手动签到（checkin）', () => {
  it('未签到时手动打卡：落库 + isCheckedInToday 翻转 + streak 推进', async () => {
    expect(useCheckinStore.getState().isCheckedInToday()).toBe(false);

    await useCheckinStore.getState().checkin('u1');

    expect(useCheckinStore.getState().isCheckedInToday()).toBe(true);
    expect(useCheckinStore.getState().currentStreak).toBe(1);
    const dates = await db.checkins.where('userId').equals('u1').toArray();
    expect(dates).toHaveLength(1);
    expect(dates[0]!.questionCount).toBe(0); // 手动打卡不计题数
  });

  it('重复手动打卡幂等：不重复建行', async () => {
    await useCheckinStore.getState().checkin('u1');
    await useCheckinStore.getState().checkin('u1');

    const dates = await db.checkins.where('userId').equals('u1').toArray();
    expect(dates).toHaveLength(1);
  });

  it('手动打卡后同日刷题 autoCheckin：不重复建行，题数在手动行上累加', async () => {
    await useCheckinStore.getState().checkin('u1');

    const result = await useCheckinStore.getState().autoCheckin(10, 8);

    expect(result.isNew).toBe(false); // 同日已有行（手动打卡）
    const dates = await db.checkins.where('userId').equals('u1').toArray();
    expect(dates).toHaveLength(1);
    expect(dates[0]!.questionCount).toBe(10);
    expect(dates[0]!.correctCount).toBe(8);
  });

  it('刷题 autoCheckin 后手动打卡：幂等跳过，计数不被覆盖', async () => {
    await useCheckinStore.getState().autoCheckin(5, 3);

    await useCheckinStore.getState().checkin('u1');

    const dates = await db.checkins.where('userId').equals('u1').toArray();
    expect(dates).toHaveLength(1);
    expect(dates[0]!.questionCount).toBe(5); // 不被手动打卡重置为 0
    expect(dates[0]!.correctCount).toBe(3);
  });
});
