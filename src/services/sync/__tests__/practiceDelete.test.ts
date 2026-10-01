import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/store/useAuthStore';
import type { User } from '@/types';
import {
  getDeletedRecordIds,
  recordDeletedRecord,
  clearDeletedRecord,
  purgeDeletedRecordsFromCloud,
  __clearDeletedRecordsForTests,
} from '../practiceDelete';

const { mockDelete } = vi.hoisted(() => ({ mockDelete: vi.fn() }));
vi.mock('@/services/api', () => ({ api: { delete: mockDelete } }));

function login(id: string): void {
  useAuthStore.setState({
    isAuthenticated: true,
    currentUser: { id } as unknown as User,
  });
}

describe('practiceDelete 删除墓碑', () => {
  beforeEach(() => {
    mockDelete.mockReset();
    localStorage.clear();
    __clearDeletedRecordsForTests('u1');
    login('u1');
  });

  describe('本地墓碑记录', () => {
    it('记录删除幂等，重复记录不产生重复项', () => {
      recordDeletedRecord('u1', 'r1');
      recordDeletedRecord('u1', 'r2');
      recordDeletedRecord('u1', 'r1'); // 重复
      expect(getDeletedRecordIds('u1')).toEqual(['r1', 'r2']);
    });

    it('按用户隔离（他人账号的墓碑不可见）', () => {
      recordDeletedRecord('u1', 'r1');
      expect(getDeletedRecordIds('u2')).toEqual([]);
    });

    it('超过 200 上限丢弃最旧墓碑', () => {
      for (let i = 1; i <= 205; i++) recordDeletedRecord('u1', `r${i}`);
      const ids = getDeletedRecordIds('u1');
      expect(ids).toHaveLength(200);
      expect(ids[0]).toBe('r6'); // r1-r5 被丢弃
      expect(ids.at(-1)).toBe('r205');
    });

    it('clearDeletedRecord 移除指定 id，其余保留', () => {
      recordDeletedRecord('u1', 'r1');
      recordDeletedRecord('u1', 'r2');
      clearDeletedRecord('u1', 'r1');
      expect(getDeletedRecordIds('u1')).toEqual(['r2']);
    });

    it('存储内容损坏时返回空数组', () => {
      localStorage.setItem('daytrack-deleted-records:u1', '{not-json');
      expect(getDeletedRecordIds('u1')).toEqual([]);
    });
  });

  describe('purgeDeletedRecordsFromCloud', () => {
    it('未登录不发请求', async () => {
      recordDeletedRecord('u1', 'r1');
      useAuthStore.setState({ isAuthenticated: false, currentUser: null });
      expect(await purgeDeletedRecordsFromCloud('u1')).toBe(0);
      expect(mockDelete).not.toHaveBeenCalled();
    });

    it('当前账号与墓碑归属不匹配时不发请求，避免误删他人副本', async () => {
      recordDeletedRecord('u2', 'r1');
      expect(await purgeDeletedRecordsFromCloud('u2')).toBe(0);
      expect(mockDelete).not.toHaveBeenCalled();
    });

    it('无墓碑时不发请求', async () => {
      expect(await purgeDeletedRecordsFromCloud('u1')).toBe(0);
      expect(mockDelete).not.toHaveBeenCalled();
    });

    it('全部成功：逐个 DELETE 并清空墓碑', async () => {
      recordDeletedRecord('u1', 'r1');
      recordDeletedRecord('u1', 'r2');
      mockDelete.mockResolvedValue({ ok: true, deleted: 1 });

      expect(await purgeDeletedRecordsFromCloud('u1')).toBe(2);
      expect(mockDelete).toHaveBeenCalledWith('/api/sync/practice/r1');
      expect(mockDelete).toHaveBeenCalledWith('/api/sync/practice/r2');
      expect(getDeletedRecordIds('u1')).toEqual([]);
    });

    it('client_id 特殊字符做 URL 编码', async () => {
      recordDeletedRecord('u1', 'r 1/2');
      mockDelete.mockResolvedValue({ ok: true });
      await purgeDeletedRecordsFromCloud('u1');
      expect(mockDelete).toHaveBeenCalledWith('/api/sync/practice/r%201%2F2');
    });

    it('部分失败：成功项清除，失败项保留待下轮重试', async () => {
      recordDeletedRecord('u1', 'ok');
      recordDeletedRecord('u1', 'bad');
      mockDelete.mockImplementation((path: string) =>
        path.endsWith('/ok') ? Promise.resolve({ ok: true }) : Promise.reject(new Error('offline')),
      );

      expect(await purgeDeletedRecordsFromCloud('u1')).toBe(1);
      expect(getDeletedRecordIds('u1')).toEqual(['bad']);
    });

    it('单轮预算耗尽：剩余墓碑保留到下一轮（与上行限流共用窗口）', async () => {
      recordDeletedRecord('u1', 'r1');
      recordDeletedRecord('u1', 'r2');
      recordDeletedRecord('u1', 'r3');
      mockDelete.mockResolvedValue({ ok: true });

      expect(await purgeDeletedRecordsFromCloud('u1', 2)).toBe(2);
      expect(mockDelete).toHaveBeenCalledTimes(2);
      expect(getDeletedRecordIds('u1')).toEqual(['r3']);
    });
  });
});