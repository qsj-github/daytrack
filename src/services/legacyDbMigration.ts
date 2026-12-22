import Dexie, { type IndexableType } from 'dexie';
import { GUEST_DB_NAME, getActiveDbName, getDbForUser } from '@/lib/db';

/**
 * D5 一次性旧库迁移：旧版单库 DayTrackDB → 当前用户命名空间。
 *
 * 背景：升级前所有账号共用 DayTrackDB；D5 改为 DayTrackDB__user_<id> 后，
 * 老用户首次登录/恢复会话时历史本地数据仍留在旧库，需要迁移到当前用户库。
 *
 * 防串号规则：
 * - 带 userId 的表只迁移 userId === 当前用户 id 的行（不把其他账号行带过来）；
 * - 无 userId 的共享表（tasks/materials/settings 等）归属首个触发迁移的账号，
 *   迁移后从旧库删除，避免后续账号重复获得；
 * - errorGenes 按 recordId 仅迁移属于本次迁移练习记录的条目；
 * - users 表仅迁移 id === 当前用户 id 的行；
 * - 迁移成功的旧库行逐表删除；旧库为空时删除整个 DayTrackDB；
 *   若旧库仍有其他账号/游客('main')行则保留，留给对应账号或既有游客合并流程处理。
 *
 * 幂等：目标库已存在同主键行时跳过写入（保留目标库较新数据），但仍删除旧库对应行；
 * 中途失败重试不会重复写入或无限循环。
 */

const USER_SCOPED_TABLES = [
  'practiceRecords',
  'knowledgeProgress',
  'weakPlans',
  'practiceSessions',
  'subjectProgress',
  'questionNotes',
  'questionMarks',
  'checkins',
  'pdfAnnotations',
  'mockExamResults',
  'chapterProgress',
] as const;

// 无 userId 的共享/缓存表：旧版所有账号共用，迁移给首个触发迁移的账号
const SHARED_TABLES = [
  'tasks',
  'tags',
  'pages',
  'docPageContents',
  'materials',
  'learningPaths',
  'settings',
  'knowledgeEntries',
  'aiExplanations',
  'featureLinks',
  'essayScores',
  'textbookCache',
] as const;

// 仅 textbookCache 主键为 nodeId，其余表主键均为 id
const PRIMARY_KEYS: Record<string, string> = {
  textbookCache: 'nodeId',
};

type Row = Record<string, unknown>;

function primaryKey(tableName: string): string {
  return PRIMARY_KEYS[tableName] ?? 'id';
}

async function countAllRows(dbInstance: ReturnType<typeof getDbForUser>): Promise<number> {
  let total = 0;
  for (const table of dbInstance.tables) {
    total += await table.count();
  }
  return total;
}

export interface LegacyMigrationResult {
  migrated: boolean;
  counts: Record<string, number>;
}

/**
 * 将旧库 DayTrackDB 中属于当前用户的数据一次性迁移到用户命名空间。
 * 返回 migrated=false 表示旧库不存在或没有当前用户可迁移的数据。
 */
export async function migrateLegacyDbToUser(userId: string): Promise<LegacyMigrationResult> {
  const uid = String(userId);
  if (!uid || uid === 'main') {
    return { migrated: false, counts: {} };
  }
  if (!(await Dexie.exists(GUEST_DB_NAME))) {
    return { migrated: false, counts: {} };
  }

  const legacyDb = getDbForUser('main');
  const userDb = getDbForUser(uid);
  const activeName = getActiveDbName();
  const closeLegacy = legacyDb.name !== activeName;
  const closeUser = userDb.name !== activeName;
  const counts: Record<string, number> = {};
  const plan: Record<string, Row[]> = {};

  try {
    // 1) 带 userId 的用户数据：仅匹配当前账号，避免把其他账号历史数据带过来
    for (const tableName of USER_SCOPED_TABLES) {
      const rows = (await legacyDb.table(tableName).toArray()) as Row[];
      const matched = rows
        .filter((row) => String(row.userId) === uid)
        .map((row) => ({ ...row, userId: uid }));
      if (matched.length) plan[tableName] = matched;
    }

    // 2) users 表仅迁移当前用户自己的本地资料
    const userRows = ((await legacyDb.table('users').toArray()) as Row[]).filter(
      (row) => String(row.id) === uid
    );
    if (userRows.length) plan.users = userRows;

    const hasUserScopedRows = USER_SCOPED_TABLES.some((name) => (plan[name]?.length ?? 0) > 0);
    const hasLegacyUserData = hasUserScopedRows || userRows.length > 0;
    if (!hasLegacyUserData) {
      // 旧库只有游客('main')数据：留给既有登录后合并提示流程，不自动迁移
      return { migrated: false, counts: {} };
    }

    // 3) 错因基因按练习记录 recordId 关联迁移
    const migratedRecordIds = new Set(
      (plan.practiceRecords ?? []).map((row) => String(row.id))
    );
    if (migratedRecordIds.size > 0) {
      const genes = ((await legacyDb.table('errorGenes').toArray()) as Row[]).filter((row) =>
        migratedRecordIds.has(String(row.recordId))
      );
      if (genes.length) plan.errorGenes = genes;
    }

    // 4) 无 userId 的共享表：迁移全部行（归属首个触发迁移的账号）
    for (const tableName of SHARED_TABLES) {
      const rows = (await legacyDb.table(tableName).toArray()) as Row[];
      if (rows.length) plan[tableName] = rows;
    }

    // 5) 写入用户库（已存在同主键则跳过，保留目标库较新数据）
    for (const [tableName, rows] of Object.entries(plan)) {
      const pk = primaryKey(tableName);
      const targetTable = userDb.table(tableName);
      const existing = await targetTable.bulkGet(rows.map((row) => row[pk] as IndexableType));
      const toPut = rows.filter((_, i) => existing[i] === undefined);
      if (toPut.length > 0) {
        await targetTable.bulkPut(toPut);
      }
      counts[tableName] = toPut.length;
    }

    // 6) 清理旧库中已迁移的行（跨库无法原子；目标库已写入，失败重试幂等）
    for (const [tableName, rows] of Object.entries(plan)) {
      const pk = primaryKey(tableName);
      await legacyDb.table(tableName).bulkDelete(rows.map((row) => row[pk] as IndexableType));
    }

    // 7) 旧库已空则删除整个旧库；否则保留其他账号/游客行
    if (closeLegacy) {
      const remaining = await countAllRows(legacyDb);
      if (remaining === 0) {
        legacyDb.close();
        await Dexie.delete(GUEST_DB_NAME);
      }
    }

    return { migrated: true, counts };
  } finally {
    if (closeLegacy) {
      try {
        legacyDb.close();
      } catch {
        /* ignore */
      }
    }
    if (closeUser) {
      try {
        userDb.close();
      } catch {
        /* ignore */
      }
    }
  }
}
