import Dexie, { type EntityTable } from 'dexie';
import { ActivityRecord } from '../types';

// 定义本地数据库
const db = new Dexie('DayTrackDB') as Dexie & {
  activities: EntityTable<
    ActivityRecord,
    'id' // 主键
  >;
};

// 数据库结构版本控制
db.version(1).stores({
  activities: '++id, category, startTime, endTime' // 索引这些字段以加快查询
});

export { db };
