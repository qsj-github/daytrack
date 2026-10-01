import type { ErrorGeneTag, PracticeRecord } from '@/types';

/**
 * 本地 PracticeRecord → /api/sync/practice 线格式。
 *
 * 后端 PracticeRecordSync 只接受 snake_case 固定字段(question_id/subject/
 * is_correct/answered_at),其余业务字段原样放入自由 data;client_id 必须是
 * 本地记录 id——服务端 (user_id, client_id) 部分唯一索引以此为幂等键,
 * outbox 重试不会重复入库。
 *
 * errorGenes（错因标签）随记录一起传输：诊断晚于首次上报时客户端会把记录
 * 重推（见 useWrongNoteStore.processWrongAnswer），服务端仅对既有行补写
 * data.errorGenes（insert-only 语义不变）；pull 端据此落回本地 errorGenes 表。
 */
export function toSyncPayload(
  record: PracticeRecord,
  genes?: ErrorGeneTag[],
): Record<string, unknown> {
  const { id, questionId, subject, isCorrect, answeredAt, ...rest } = record;
  const data: Record<string, unknown> = { ...rest };
  if (genes && genes.length > 0) {
    // 只传输跨端重建必要的字段（id 用确定性 `${recordId}-gene-${i}`，pull 端幂等去重）
    data.errorGenes = genes.map(g => ({
      id: g.id,
      category: g.category,
      knowledgePoint: g.knowledgePoint,
      reason: g.reason,
      confidence: g.confidence,
      suggestion: g.suggestion,
      createdAt: g.createdAt,
    }));
  }
  return {
    client_id: id,
    question_id: questionId,
    subject: subject || 'unknown', // 后端 min_length=1,脏数据兜底
    is_correct: isCorrect,
    answered_at: answeredAt,
    data,
  };
}
