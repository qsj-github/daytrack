import Dexie, { type EntityTable } from 'dexie';
import { Task, JournalPage, Page, JournalPageContent, DocPageContent, TaskTag, StudyMaterial, LearningPath, SiteCategory, XPRecord, UserProfile, AppSettings, User, EmbeddingCache, RagMessage, KnowledgeEntry, RagDailyQuota, PracticeRecord, KnowledgeProgress } from '../types';

const db = new Dexie('DayTrackDB') as Dexie & {
  users: EntityTable<User, 'id'>;
  tasks: EntityTable<Task, 'id'>;
  tags: EntityTable<TaskTag, 'id'>;
  journalPages: EntityTable<JournalPage, 'id'>;
  pages: EntityTable<Page, 'id'>;
  journalPageContents: EntityTable<JournalPageContent, 'id'>;
  docPageContents: EntityTable<DocPageContent, 'id'>;
  materials: EntityTable<StudyMaterial, 'id'>;
  learningPaths: EntityTable<LearningPath, 'id'>;
  siteCategories: EntityTable<SiteCategory, 'id'>;
  xpRecords: EntityTable<XPRecord, 'id'>;
  userProfile: EntityTable<UserProfile, 'id'>;
  settings: EntityTable<AppSettings, 'id'>;
  embeddingCache: EntityTable<EmbeddingCache, 'id'>;
  ragMessages: EntityTable<RagMessage, 'id'>;
  ragDailyQuota: EntityTable<RagDailyQuota, 'date'>;
  knowledgeEntries: EntityTable<KnowledgeEntry, 'id'>;
  practiceRecords: EntityTable<PracticeRecord, 'id'>;
  knowledgeProgress: EntityTable<KnowledgeProgress, 'id'>;
};

db.version(1).stores({
  tasks: 'id, status, priority, dueDate, createdAt',
  journalPages: 'id, date'
});

db.version(2).stores({
  tasks: 'id, status, priority, dueDate, createdAt, *tags',
  tags: '++id, name, color',
  pages: 'id, type, parentId, taskId, date, createdAt, *tags'
});

db.version(3).stores({
  materials: 'id, type, status, difficulty, learningPathId, createdAt, *tags',
  learningPaths: 'id, createdAt',
  siteCategories: '++id, domain',
  xpRecords: '++id, source, earnedAt',
  userProfile: 'id',
  settings: 'id'
});

db.version(4).stores({
  users: 'id, username, role, createdAt',
});

db.version(5).stores({
  journalPageContents: 'id',
  docPageContents: 'id',
});

db.version(6).stores({
  embeddingCache: 'id, sourceType, createdAt',
  ragMessages: 'id, createdAt',
  ragDailyQuota: 'date',
  knowledgeEntries: 'id, subject, chapter',
});

db.version(7).stores({
  practiceRecords: 'id, questionId, userId, subject, isCorrect, answeredAt, nextReviewAt',
  knowledgeProgress: 'id, subjectId, nodeId, userId',
});

export { db };
