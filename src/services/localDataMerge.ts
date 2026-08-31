import { db } from '@/lib/db';

/**
 * 未登录期间(userId='main')产生的本地数据,登录后并入当前账号。
 *
 * - practiceRecords 改写 userId 并置 syncStatus='pending',由 practiceSync 幂等上报;
 * - weakPlans 同步改写 userId 并按 v23 迁移同一规则重写 id(userId 前缀),
 *   与当前用户既有计划撞键时合并 recordIds;tasks 中的旧 plan id 引用同步重映射;
 * - errorGenes 按 recordId 关联、practiceSessions 无下游引用,仅需改写归属。
 */

/** 统计未登录期间产生的练习记录数(>0 时登录页提示合并) */
export async function checkUnclaimedLocalData(): Promise<number> {
  return db.practiceRecords.where('userId').equals('main').count();
}

/** 执行合并,返回合并的练习记录数 */
export async function mergeLocalDataIntoCurrentUser(userId: string): Promise<number> {
  let mergedRecords = 0;

  await db.transaction(
    'rw',
    db.practiceRecords,
    db.weakPlans,
    db.practiceSessions,
    db.tasks,
    async () => {
      // 1) 练习记录改归属
      const records = await db.practiceRecords.where('userId').equals('main').toArray();
      for (const record of records) {
        await db.practiceRecords.update(record.id, { userId, syncStatus: 'pending' });
        mergedRecords++;
      }

      // 2) 补弱计划改归属并重写 id;撞键时合并进目标计划
      const plans = await db.weakPlans.where('userId').equals('main').toArray();
      for (const plan of plans) {
        const newId = `${userId}:${plan.subject}-${plan.knowledgePoint}-${plan.errorCategory}`
          .replace(/\s+/g, '-')
          .toLowerCase();
        const existing = await db.weakPlans.get(newId);
        if (existing) {
          await db.weakPlans.update(existing.id, {
            recordIds: [...new Set([...existing.recordIds, ...plan.recordIds])],
            practiceCount: existing.practiceCount + plan.practiceCount,
            correctCount: existing.correctCount + plan.correctCount,
          });
          await db.weakPlans.delete(plan.id);
        } else {
          await db.weakPlans.put({ ...plan, id: newId, userId });
        }
      }

      // 3) 练习会话改归属(仅统计用途)
      const sessions = await db.practiceSessions.where('userId').equals('main').toArray();
      for (const session of sessions) {
        await db.practiceSessions.update(session.id, { userId });
      }

      // 4) 任务里对 'main:' 前缀 plan id 的引用重映射
      const tasks = await db.tasks.toArray();
      for (const task of tasks) {
        const linked = task.linkedWeaknessPlanIds;
        if (!Array.isArray(linked) || linked.length === 0) continue;
        const remapped = linked.map((id) =>
          id.startsWith('main:') ? `${userId}:${id.slice('main:'.length)}` : id
        );
        if (remapped.some((id, i) => linked[i] !== id)) {
          await db.tasks.update(task.id, { linkedWeaknessPlanIds: remapped });
        }
      }
    }
  );

  return mergedRecords;
}
