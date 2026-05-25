import Dexie, { type EntityTable } from 'dexie';
import { Task, JournalPage, Page, JournalPageContent, DocPageContent, TaskTag, StudyMaterial, LearningPath, XPRecord, UserProfile, AppSettings, User, EmbeddingCache, RagMessage, KnowledgeEntry, RagDailyQuota, PracticeRecord, KnowledgeProgress, ErrorGeneTag, WeaknessPlan, PracticeSession, AiExplanation, SubjectProgress, QuestionNote, FeatureLink, QuestionMark } from '../types';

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
  xpRecords: EntityTable<XPRecord, 'id'>;
  userProfile: EntityTable<UserProfile, 'id'>;
  settings: EntityTable<AppSettings, 'id'>;
  embeddingCache: EntityTable<EmbeddingCache, 'id'>;
  ragMessages: EntityTable<RagMessage, 'id'>;
  ragDailyQuota: EntityTable<RagDailyQuota, 'date'>;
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

db.version(8).stores({
  errorGenes: 'id, recordId, category, knowledgePoint, createdAt',
  weakPlans: 'id, userId, subject, knowledgePoint, errorCategory, phase, nextReviewAt',
  practiceSessions: 'id, userId, subject, startedAt',
});

db.version(9).stores({
  aiExplanations: 'id, questionId, createdAt',
});

db.version(10).stores({
  subjectProgress: 'id, userId, subject',
});

db.version(11).stores({
  questionNotes: 'id, questionId, userId, createdAt, updatedAt',
});

db.version(12).stores({
  featureLinks: 'id, [sourceType+sourceId], targetPath, createdAt',
});

db.version(13).stores({
  questionMarks: 'id, questionId, userId, type, subject, createdAt',
});

db.version(14).stores({
  tasks: 'id, status, priority, dueDate, createdAt, *tags, *linkedQuestionIds, *linkedWeaknessPlanIds, *linkedMaterialIds',
  materials: 'id, type, status, difficulty, learningPathId, createdAt, *tags, *linkedQuestionIds',
  weakPlans: 'id, userId, subject, knowledgePoint, errorCategory, phase, nextReviewAt, *linkedTaskIds',
});

export { db };
