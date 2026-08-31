import type { PracticeRecord } from '@/types';

/**
 * 本地 PracticeRecord → /api/sync/practice 线格式。
 *
 * 后端 PracticeRecordSync 只接受 snake_case 固定字段(question_id/subject/
 * is_correct/answered_at),其余业务字段原样放入自由 data;client_id 必须是
 * 本地记录 id——服务端 (user_id, client_id) 部分唯一索引以此为幂等键,
 * outbox 重试不会重复入库。
 */
export function toSyncPayload(record: PracticeRecord): Record<string, unknown> {
  const { id, questionId, subject, isCorrect, answeredAt, ...rest } = record;
  return {
    client_id: id,
    question_id: questionId,
    subject: subject || 'unknown', // 后端 min_length=1,脏数据兜底
    is_correct: isCorrect,
    answered_at: answeredAt,
    data: rest,
  };
}
