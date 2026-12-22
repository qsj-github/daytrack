import { getActiveDbName, getDbForUser } from '@/lib/db';

/**
 * 未登录期间(userId='main')产生的本地数据,登录后并入当前账号。
 *
 * D5 起未登录数据位于游客库（DayTrackDB），登录用户位于独立库
 * （DayTrackDB__user_<userId>），因此本文件按“跨库迁移”实现：
 * 先写入用户库事务，再从游客库删除已迁移行（跨库无法原子，失败时下次重试幂等）。
 *
 * - practiceRecords 改写 userId 并置 syncStatus='pending',由 practiceSync 幂等上报;
 * - errorGenes 按 recordId 关联随练习记录迁移;
 * - weakPlans 同步改写 userId 并按 v23 迁移同一规则重写 id(userId 前缀),
 *   与当前用户既有计划撞键时合并 recordIds;tasks 中的旧 plan id 引用同步重映射;
 * - questionNotes 改写归属;questionMarks 额外重写 id(id 含 userId 前缀);
 * - practiceSessions 无下游引用,仅需改写归属。
 */

/** 统计未登录期间产生的练习记录数(>0 时登录页提示合并) */
export async function checkUnclaimedLocalData(): Promise<number> {
  const guestDb = getDbForUser('main');
  const shouldClose = guestDb.name !== getActiveDbName();
  try {
    return await guestDb.practiceRecords.where('userId').equals('main').count();
  } finally {
    if (shouldClose) guestDb.close();
  }
}

/** 执行合并,返回合并的练习记录数 */
export async function mergeLocalDataIntoCurrentUser(userId: string): Promise<number> {
  const guestDb = getDbForUser('main');
  const userDb = getDbForUser(userId);
  const activeName = getActiveDbName();
  const shouldCloseGuest = guestDb.name !== activeName;
  const shouldCloseUser = userDb.name !== activeName;
  let mergedRecords = 0;

  try {
    const records = await guestDb.practiceRecords.where('userId').equals('main').toArray();
    const recordIds = records.map((r) => r.id);
    const errorGenes = recordIds.length
      ? await guestDb.errorGenes.where('recordId').anyOf(recordIds).toArray()
      : [];
    const plans = await guestDb.weakPlans.where('userId').equals('main').toArray();
    const sessions = await guestDb.practiceSessions.where('userId').equals('main').toArray();
    const guestTasks = await guestDb.tasks.toArray();
    const notes = await guestDb.questionNotes.where('userId').equals('main').toArray();
    const marks = await guestDb.questionMarks.where('userId').equals('main').toArray();

    await userDb.transaction(
      'rw',
      [
        userDb.practiceRecords,
        userDb.errorGenes,
        userDb.weakPlans,
        userDb.practiceSessions,
        userDb.tasks,
        userDb.questionNotes,
        userDb.questionMarks,
      ],
      async () => {
        // 1) 练习记录与错因基因迁移
        for (const record of records) {
          await userDb.practiceRecords.put({ ...record, userId, syncStatus: 'pending' });
        }
        mergedRecords = records.length;
        for (const gene of errorGenes) {
          await userDb.errorGenes.put(gene);
        }

        // 2) 补弱计划改归属并重写 id;撞键时合并进目标计划
        for (const plan of plans) {
          const newId = `${userId}:${plan.subject}-${plan.knowledgePoint}-${plan.errorCategory}`
            .replace(/\s+/g, '-')
            .toLowerCase();
          const existing = await userDb.weakPlans.get(newId);
          if (existing) {
            await userDb.weakPlans.put({
              ...existing,
              recordIds: [...new Set([...existing.recordIds, ...plan.recordIds])],
              practiceCount: existing.practiceCount + plan.practiceCount,
              correctCount: existing.correctCount + plan.correctCount,
              syncStatus: 'pending',
              updatedAt: Date.now(),
            });
          } else {
            await userDb.weakPlans.put({
              ...plan,
              id: newId,
              userId,
              syncStatus: 'pending',
              updatedAt: Date.now(),
            });
          }
        }

        // 3) 练习会话改归属(仅统计用途)
        for (const session of sessions) {
          await userDb.practiceSessions.put({ ...session, userId });
        }

        // 4) 游客任务迁移到用户库，并重映射 'main:' 前缀 plan id 引用
        for (const task of guestTasks) {
          const linked = task.linkedWeaknessPlanIds;
          const remapped = Array.isArray(linked)
            ? linked.map((id) =>
                id.startsWith('main:') ? `${userId}:${id.slice('main:'.length)}` : id
              )
            : linked;
          const existingTask = await userDb.tasks.get(task.id);
          if (existingTask) {
            const mergedLinked = Array.isArray(remapped)
              ? [...new Set([...(existingTask.linkedWeaknessPlanIds ?? []), ...remapped])]
              : existingTask.linkedWeaknessPlanIds;
            await userDb.tasks.put({
              ...existingTask,
              ...task,
              linkedWeaknessPlanIds: mergedLinked,
            });
          } else {
            await userDb.tasks.put({ ...task, linkedWeaknessPlanIds: remapped });
          }
        }

        // 5) 题目笔记改归属(id 为 safeId,无需重写)
        for (const note of notes) {
          await userDb.questionNotes.put({ ...note, userId, syncStatus: 'pending' });
        }

        // 6) 题目标记改归属并重写 id(id 含 userId 前缀,与 toggleMark 规则一致)
        for (const mark of marks) {
          await userDb.questionMarks.put({
            ...mark,
            id: `${userId}-${mark.questionId}-${mark.type}`,
            userId,
            syncStatus: 'pending',
          });
        }
      }
    );

    // 目标库写入成功后清理游客库中已迁移行；跨库非原子，若中途失败残留行下次可重试
    await guestDb.transaction(
      'rw',
      [
        guestDb.practiceRecords,
        guestDb.errorGenes,
        guestDb.weakPlans,
        guestDb.practiceSessions,
        guestDb.tasks,
        guestDb.questionNotes,
        guestDb.questionMarks,
      ],
      async () => {
        if (records.length) await guestDb.practiceRecords.bulkDelete(recordIds);
        if (errorGenes.length) await guestDb.errorGenes.bulkDelete(errorGenes.map((g) => g.id));
        if (plans.length) await guestDb.weakPlans.bulkDelete(plans.map((p) => p.id));
        if (sessions.length) await guestDb.practiceSessions.bulkDelete(sessions.map((s) => s.id));
        if (guestTasks.length) await guestDb.tasks.bulkDelete(guestTasks.map((t) => t.id));
        if (notes.length) await guestDb.questionNotes.bulkDelete(notes.map((n) => n.id));
        if (marks.length) await guestDb.questionMarks.bulkDelete(marks.map((m) => m.id));
      }
    );

    return mergedRecords;
  } finally {
    if (shouldCloseGuest) guestDb.close();
    if (shouldCloseUser) userDb.close();
  }
}
