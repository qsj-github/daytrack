import Dexie, { type EntityTable } from 'dexie';
import { ActivityRecord, Task, JournalPage, Page, JournalPageContent, DocPageContent, TaskTag } from '../types';

// 定义本地数据库
const db = new Dexie('DayTrackDB') as Dexie & {
  activities: EntityTable<ActivityRecord, 'id'>;
  tasks: EntityTable<Task, 'id'>;
  tags: EntityTable<TaskTag, 'id'>;      // ← 新增：任务标签表
  journalPages: EntityTable<JournalPage, 'id'>;
  pages: EntityTable<Page, 'id'>;
  journalPageContents: EntityTable<JournalPageContent, 'id'>;
  docPageContents: EntityTable<DocPageContent, 'id'>;
};

// 数据库结构版本控制
db.version(1).stores({
  activities: '++id, category, startTime, endTime' // 索引这些字段以加快查询
});

db.version(2).stores({
  tasks: 'id, status, priority, dueDate, createdAt',
  journalPages: 'id, date'
}).upgrade(() => {
  // 无需数据迁移，仅新增表结构
});

// Version 4: 任务标签系统 + 页面标签支持
db.version(4).stores({
  tasks: 'id, status, priority, dueDate, createdAt, *tags',  // *tags = 多值索引
  tags: '++id, name, color',  // name 唯一索引，防止重复
  pages: 'id, type, parentId, taskId, date, createdAt, *tags'  // 页面标签多值索引
}).upgrade(async (tx) => {
  // 无数据迁移，新增表结构（Dexie 会自动创建表）
  console.log('DB v4: tags table created, pages tags index added');
});

export { db };
