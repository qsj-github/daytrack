import Dexie, { type EntityTable } from 'dexie';
import { type Task, type Page, type DocPageContent, type TaskTag, type StudyMaterial, type LearningPath, type AppSettings, type User, type KnowledgeEntry, type PracticeRecord, type KnowledgeProgress, type ErrorGeneTag, type WeaknessPlan, type PracticeSession, type AiExplanation, type SubjectProgress, type QuestionNote, type FeatureLink, type QuestionMark, type CheckinDay, type PDFAnnotation, type EssayScoreCache, type ChapterProgress, type TextbookCacheEntry, type MockExamResult } from '../types';

export const GUEST_USER_ID = 'main';
export const GUEST_DB_NAME = 'DayTrackDB';

export type DayTrackDb = Dexie & {
  users: EntityTable<User, 'id'>;
  tasks: EntityTable<Task, 'id'>;
  tags: EntityTable<TaskTag, 'id'>;
  pages: EntityTable<Page, 'id'>;
  docPageContents: EntityTable<DocPageContent, 'id'>;
  materials: EntityTable<StudyMaterial, 'id'>;
  learningPaths: EntityTable<LearningPath, 'id'>;
  settings: EntityTable<AppSettings, 'id'>;
  knowledgeEntries: EntityTable<KnowledgeEntry, 'id'>;
  practiceRecords: EntityTable<PracticeRecord, 'id'>;
  knowledgeProgress: EntityTable<KnowledgeProgress, 'id'>;
  errorGenes: EntityTable<ErrorGeneTag, 'id'>;
  weakPlans: EntityTable<WeaknessPlan, 'id'>;
  practiceSessions: EntityTable<PracticeSession, 'id'>;
  aiExplanations: EntityTable<AiExplanation, 'id'>;
  subjectProgress: EntityTable<SubjectProgress, 'id'>;
  questionNotes: EntityTable<QuestionNote, 'id'>;
  featureLinks: EntityTable<FeatureLink, 'id'>;
  questionMarks: EntityTable<QuestionMark, 'id'>;
  checkins: EntityTable<CheckinDay, 'id'>;
  pdfAnnotations: EntityTable<PDFAnnotation, 'id'>;
  essayScores: EntityTable<EssayScoreCache, 'id'>;
  chapterProgress: EntityTable<ChapterProgress, 'id'>;
  textbookCache: EntityTable<TextbookCacheEntry, 'nodeId'>;
  mockExamResults: EntityTable<MockExamResult, 'id'>;
};

/** 未登录/游客沿用旧库名 DayTrackDB（兼容既有本地数据与迁移测试）；登录用户使用带 user id 的独立库。 */
export function getDbNameForUser(userId?: string | null): string {
  const id =
    userId === undefined || userId === null || String(userId) === ''
      ? GUEST_USER_ID
      : String(userId);
  if (id === GUEST_USER_ID) return GUEST_DB_NAME;
  return `DayTrackDB__user_${encodeURIComponent(id)}`;
}

function createUserDb(name: string): DayTrackDb {
  const instance = new Dexie(name) as DayTrackDb;

instance.version(1).stores({
  tasks: 'id, status, priority, dueDate, createdAt',
});

instance.version(2).stores({
  tasks: 'id, status, priority, dueDate, createdAt, *tags',
  tags: '++id, name, color',
  pages: 'id, type, parentId, taskId, date, createdAt, *tags'
});

instance.version(3).stores({
  materials: 'id, type, status, difficulty, learningPathId, createdAt, *tags',
  learningPaths: 'id, createdAt',
  settings: 'id'
});

instance.version(4).stores({
  users: 'id, username, role, createdAt',
});

instance.version(5).stores({
  docPageContents: 'id',
});

instance.version(6).stores({
  knowledgeEntries: 'id, subject, chapter',
});

instance.version(7).stores({
  practiceRecords: 'id, questionId, userId, subject, isCorrect, answeredAt, nextReviewAt',
  knowledgeProgress: 'id, subjectId, nodeId, userId',
});

instance.version(8).stores({
  errorGenes: 'id, recordId, category, knowledgePoint, createdAt',
  weakPlans: 'id, userId, subject, knowledgePoint, errorCategory, phase, nextReviewAt',
  practiceSessions: 'id, userId, subject, startedAt',
});

instance.version(9).stores({
  aiExplanations: 'id, questionId, createdAt',
});

instance.version(10).stores({
  subjectProgress: 'id, userId, subject',
});

instance.version(11).stores({
  questionNotes: 'id, questionId, userId, createdAt, updatedAt',
});

instance.version(12).stores({
  featureLinks: 'id, [sourceType+sourceId], targetPath, createdAt',
});

instance.version(13).stores({
  questionMarks: 'id, questionId, userId, type, subject, createdAt',
});

instance.version(14).stores({
  tasks: 'id, status, priority, dueDate, createdAt, *tags, *linkedQuestionIds, *linkedWeaknessPlanIds, *linkedMaterialIds',
  materials: 'id, type, status, difficulty, learningPathId, createdAt, *tags, *linkedQuestionIds',
  weakPlans: 'id, userId, subject, knowledgePoint, errorCategory, phase, nextReviewAt, *linkedTaskIds',
});

instance.version(15).stores({
  checkins: 'id, userId, date, timestamp',
  practiceRecords: 'id, questionId, userId, subject, isCorrect, answeredAt, nextReviewAt, reviewedCount',
});

instance.version(16).stores({
  pdfAnnotations: '++id, userId, materialId, page, type, createdAt',
});

instance.version(17).stores({
  practiceSessions: 'id, userId, subject, startedAt, syncStatus, updated_at',
}).upgrade(async (tx) => {
  // 为已有记录填充默认值：syncStatus='synced', updated_at=Date.now()
  const table = tx.table('practiceSessions');
  await table.toCollection().modify((session: { syncStatus?: string; updated_at?: number }) => {
    if (!session.syncStatus) session.syncStatus = 'synced';
    if (!session.updated_at) session.updated_at = Date.now();
  });
});

instance.version(18).stores({}).upgrade(async (tx) => {
  // 删除未使用的表
  for (const store of ['xpRecords', 'userProfile', 'embeddingCache', 'ragMessages', 'ragDailyQuota']) {
    if (tx.idbtrans.db.objectStoreNames.contains(store)) {
      tx.idbtrans.db.deleteObjectStore(store);
    }
  }
});

instance.version(19).stores({
  qaHistory: 'id, subject, createdAt',
});

instance.version(20).stores({
  // scoring 分支：新增 essayScores 缓存表
  essayScores: 'id, questionId, scoredAt',
  // kg 分支：aiExplanations 索引新增 expiresAt
  aiExplanations: 'id, questionId, createdAt, expiresAt',
}).upgrade(async (tx) => {
  // 为旧 aiExplanations 记录补默认值
  const TTL_MS = 7 * 24 * 3600 * 1000;
  await tx.table('aiExplanations').toCollection().modify((record) => {
    if (!record.expiresAt) {
      // 旧记录按 createdAt + 7 天计算，已过期的设为 0（触发重新生成）
      record.expiresAt = record.createdAt ? record.createdAt + TTL_MS : 0;
    }
    if (!record.sources) {
      record.sources = [];
    }
    if (record.userAnswer === undefined) {
      record.userAnswer = '';
    }
  });
});

instance.version(21).stores({
  chapterProgress: 'id, userId, subjectId, nodeId, status, lastReadAt',
  textbookCache: 'nodeId, fetchedAt',
});
// v21 升级无需数据迁移，新表自动创建

// v22: materials 表加 nodeIds 多值索引
instance.version(22).stores({
  materials: 'id, type, status, difficulty, learningPathId, createdAt, *tags, *linkedQuestionIds, *nodeIds',
});
// v22 升级无需数据迁移：旧资料 nodeIds 为 undefined，查询时用 ?.includes() 兼容

// v23: ① practiceRecords 增加同步 outbox 状态;② weakPlans id 加入 userId 前缀(多账号隔离)
interface TaskWithPlanLinks {
  id: string;
  linkedWeaknessPlanIds?: string[];
}

instance.version(23).stores({
  practiceRecords: 'id, questionId, userId, subject, isCorrect, answeredAt, nextReviewAt, reviewedCount, syncStatus',
  weakPlans: 'id, userId, subject, knowledgePoint, errorCategory, phase, nextReviewAt, *linkedTaskIds',
}).upgrade(async (tx) => {
  // 存量练习记录从未成功同步(历史上 payload 字段格式不匹配全部 422),全部标记 pending
  // 交由 practiceSync 回填;回填幂等:服务端按 (user_id, client_id) 部分唯一索引去重
  await tx.table('practiceRecords').toCollection().modify((record: { syncStatus?: string }) => {
    if (!record.syncStatus) record.syncStatus = 'pending';
  });

  // weakPlans 旧 id 无 userId 前缀 → 重写为 `${userId}:${业务键}`,多账号不再共用计划;
  // tasks.linkedWeaknessPlanIds 中的旧 id 同步重映射,否则任务关联悬空
  const plansTable = tx.table('weakPlans');
  const plans = (await plansTable.toArray()) as WeaknessPlan[];
  const idMap = new Map<string, string>();
  const merged = new Map<string, WeaknessPlan>();
  for (const plan of plans) {
    const newId = `${plan.userId}:${plan.subject}-${plan.knowledgePoint}-${plan.errorCategory}`
      .replace(/\s+/g, '-')
      .toLowerCase();
    if (plan.id === newId) continue;
    idMap.set(plan.id, newId);
    try {
      const existing = merged.get(newId);
      if (existing) {
        // 理论上旧 id 全局唯一不会撞新键,防御性合并:recordIds 取并集,计数取较大值
        existing.recordIds = [...new Set([...existing.recordIds, ...plan.recordIds])];
        existing.practiceCount = Math.max(existing.practiceCount, plan.practiceCount);
        existing.correctCount = Math.max(existing.correctCount, plan.correctCount);
        existing.consecutiveCorrect = Math.max(existing.consecutiveCorrect, plan.consecutiveCorrect);
      } else {
        merged.set(newId, { ...plan, id: newId });
      }
    } catch (err) {
      // 单行坏数据跳过,不阻塞整个升级事务
      console.warn('[db v23] weakPlans 行合并失败,保持旧行:', plan.id, err);
    }
  }
  // 单行磁盘级失败(配额耗尽等)不阻断整个升级事务:失败行保持旧格式并留日志
  const putOk = new Set<string>();
  for (const plan of merged.values()) {
    try {
      await plansTable.put(plan);
      putOk.add(plan.id);
    } catch (err) {
      console.warn('[db v23] weakPlans 行迁移失败,保持旧格式:', plan.id, err);
    }
  }
  // 删除旧 id 行(新 id 行已写入;碰撞合并的旧行也在 idMap 中);
  // 新行未写入成功时跳过删除,避免旧行被清掉造成数据丢失
  for (const [oldId, newId] of idMap) {
    if (!putOk.has(newId)) continue;
    try {
      await plansTable.delete(oldId);
    } catch (err) {
      console.warn('[db v23] weakPlans 旧行删除失败,保持原样:', oldId, err);
    }
  }

  const tasksTable = tx.table('tasks');
  const tasks = (await tasksTable.toArray()) as TaskWithPlanLinks[];
  for (const task of tasks) {
    const linked = task.linkedWeaknessPlanIds;
    if (!Array.isArray(linked) || linked.length === 0) continue;
    const remapped = linked.map((id) => idMap.get(id) ?? id);
    if (remapped.some((id, i) => linked[i] !== id)) {
      await tasksTable.update(task.id, { linkedWeaknessPlanIds: [...new Set(remapped)] });
    }
  }
});

// v24: 真题整卷模考成绩（新表，无需数据迁移）
instance.version(24).stores({
  mockExamResults: 'id, userId, year, finishedAt',
});

// v25: 下线独立「知识问答」页，删除 qaHistory 表
instance.version(25).stores({
  qaHistory: null,
});

// v26: 三类可变学习实体接入跨端同步 outbox（补弱计划/题目笔记/题目标记）
instance.version(26).stores({
  weakPlans: 'id, userId, subject, knowledgePoint, errorCategory, phase, nextReviewAt, *linkedTaskIds, syncStatus',
  questionNotes: 'id, questionId, userId, createdAt, updatedAt, syncStatus',
  questionMarks: 'id, questionId, userId, type, subject, createdAt, syncStatus',
}).upgrade(async (tx) => {
  // 存量行从未同步过，全部标记 pending 交由 entitySync 首次冲刷；
  // 上行按 client_id 幂等，重复冲刷无副作用（与 v23 practiceRecords 回填同策略）
  await tx.table('weakPlans').toCollection().modify((record: Partial<WeaknessPlan>) => {
    if (!record.syncStatus) record.syncStatus = 'pending';
    // 计划以 updatedAt 作 LWW 版本戳：存量行物化为最后活动时间，避免版本退化为 0
    if (record.updatedAt === undefined) {
      record.updatedAt = record.lastPracticedAt ?? record.detectedAt ?? Date.now();
    }
  });
  for (const tableName of ['questionNotes', 'questionMarks']) {
    await tx.table(tableName).toCollection().modify((record: { syncStatus?: string }) => {
      if (!record.syncStatus) record.syncStatus = 'pending';
    });
  }
});

  return instance;
}

// ==================== 按用户隔离的数据库命名空间（D5） ====================
// - 登录用户：DayTrackDB__user_<encodeURIComponent(userId)>，切换账号只读当前账号库；
// - 未登录/游客：沿用旧库 DayTrackDB（与既有 main 数据、迁移测试兼容）；
// - 登出：只切回游客命名空间，不删除用户库（保留未同步进度）；
// - 注销账号：deleteUserNamespace(userId) 删除该用户命名空间。

function readPersistedUserId(): string {
  try {
    if (typeof localStorage === 'undefined') return GUEST_USER_ID;
    const raw = localStorage.getItem('daytrack-auth');
    if (!raw) return GUEST_USER_ID;
    const parsed = JSON.parse(raw) as { state?: { currentUser?: { id?: unknown } } };
    const id = parsed?.state?.currentUser?.id;
    if (id === undefined || id === null || String(id) === '') return GUEST_USER_ID;
    return String(id);
  } catch {
    return GUEST_USER_ID;
  }
}

let activeDb: DayTrackDb | null = null;
let activeName: string | null = null;
// 仅在模块初始化时读取一次持久化用户（页面刷新恢复命名空间）；
// 之后只由认证 action 的 setActiveDbUser 显式切换，避免运行期任意 localStorage 变化导致库漂移。
let activeUserIdOverride: string = readPersistedUserId();

function getActiveDb(): DayTrackDb {
  const name = getDbNameForUser(activeUserIdOverride);
  if (!activeDb || activeName !== name) {
    activeDb?.close();
    activeDb = createUserDb(name);
    activeName = name;
  }
  return activeDb;
}

/** 切换当前活跃的 IndexedDB 命名空间（登录/登出时由 useAuthStore 调用）。 */
export function setActiveDbUser(userId?: string | null): void {
  const id =
    userId === undefined || userId === null || String(userId) === ''
      ? GUEST_USER_ID
      : String(userId);
  activeUserIdOverride = id;
  const name = getDbNameForUser(id);
  if (activeDb && activeName === name) return;
  activeDb?.close();
  activeDb = createUserDb(name);
  activeName = name;
}

export function getActiveDbName(): string {
  return activeDb?.name ?? getDbNameForUser(activeUserIdOverride);
}

/** 获取指定用户的独立 Dexie 实例；若恰好是当前活跃库则复用，否则返回新实例（调用方负责 close）。 */
export function getDbForUser(userId?: string | null): DayTrackDb {
  const name = getDbNameForUser(userId);
  if (activeDb && activeName === name) return activeDb;
  return createUserDb(name);
}

/** 注销账号时删除该用户的 IndexedDB 命名空间（仅删除该 user id 对应库）。 */
export async function deleteUserNamespace(userId?: string | null): Promise<void> {
  const name = getDbNameForUser(userId);
  if (activeDb && activeName === name) {
    activeDb.close();
    activeDb = null;
    activeName = null;
    activeUserIdOverride = GUEST_USER_ID;
  }
  await Dexie.delete(name);
}

/**
 * 动态代理：所有 `db.xxx` 访问都路由到当前活跃命名空间。
 * 这样 ~50 个既有业务模块无需改动导入方式即可按用户隔离；
 * 切换账号时自动关闭旧连接并打开新用户库。
 */
export const db = new Proxy({} as DayTrackDb, {
  get(_target, prop) {
    const active = getActiveDb();
    const value = Reflect.get(active, prop, active);
    return typeof value === 'function' ? value.bind(active) : value;
  },
  set(_target, prop, value) {
    const active = getActiveDb();
    return Reflect.set(active, prop, value, active);
  },
  has(_target, prop) {
    return prop in getActiveDb();
  },
  getOwnPropertyDescriptor(_target, prop) {
    const desc = Object.getOwnPropertyDescriptor(getActiveDb(), prop);
    // Proxy 约束：目标为空对象，需返回 configurable 描述符
    return desc ? { ...desc, configurable: true } : undefined;
  },
  ownKeys() {
    return Reflect.ownKeys(getActiveDb());
  },
}) as DayTrackDb;
