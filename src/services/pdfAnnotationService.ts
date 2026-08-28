/**
 * PDF 批注服务 — 高亮、笔记、书签
 * 使用 Dexie DB 持久化存储
 */
import { db } from '@/lib/db';
import type { PDFAnnotation } from '@/types';

// Re-export for convenience
export type { PDFAnnotation };

// ===================== CRUD =====================

/** 获取某份资料的所有批注 */
export async function getAnnotations(materialId: string, userId: string): Promise<PDFAnnotation[]> {
  return db.pdfAnnotations
    .where('materialId').equals(materialId)
    .and((a) => a.userId === userId)
    .sortBy('page');
}

/** 获取某页批注 */
export async function getPageAnnotations(
  materialId: string,
  page: number,
  userId: string,
): Promise<PDFAnnotation[]> {
  return db.pdfAnnotations
    .where('materialId').equals(materialId)
    .and((a) => a.userId === userId && a.page === page)
    .toArray();
}

/** 添加批注 */
export async function addAnnotation(
  annotation: Omit<PDFAnnotation, 'id' | 'createdAt'>,
): Promise<number> {
  return db.pdfAnnotations.add({
    ...annotation,
    createdAt: Date.now(),
  }) as Promise<number>;
}

/** 更新批注（仅允许操作属于该用户的记录） */
export async function updateAnnotation(
  id: number,
  userId: string,
  changes: Partial<Pick<PDFAnnotation, 'color' | 'text' | 'comment' | 'position'>>,
): Promise<void> {
  const existing = await db.pdfAnnotations.get(id);
  if (!existing || existing.userId !== userId) return;
  await db.pdfAnnotations.update(id, changes);
}

/** 删除批注（仅允许操作属于该用户的记录） */
export async function deleteAnnotation(id: number, userId: string): Promise<void> {
  const existing = await db.pdfAnnotations.get(id);
  if (!existing || existing.userId !== userId) return;
  await db.pdfAnnotations.delete(id);
}

/** 删除某资料全部批注 */
export async function clearAnnotations(materialId: string, userId: string): Promise<void> {
  const ids = await db.pdfAnnotations
    .where('materialId').equals(materialId)
    .and((a) => a.userId === userId)
    .primaryKeys();
  await db.pdfAnnotations.bulkDelete(ids);
}

// ===================== 查询 =====================

/** 获取书签列表（按页码排序） */
export async function getBookmarks(
  materialId: string,
  userId: string,
): Promise<PDFAnnotation[]> {
  return db.pdfAnnotations
    .where('materialId').equals(materialId)
    .and((a) => a.userId === userId && a.type === 'bookmark')
    .sortBy('page');
}

/** 获取批注统计 */
export async function getAnnotationStats(
  materialId: string,
  userId: string,
): Promise<{ highlights: number; notes: number; bookmarks: number; pages: number }> {
  const all = await getAnnotations(materialId, userId);
  const pageSet = new Set(all.map((a) => a.page));
  return {
    highlights: all.filter((a) => a.type === 'highlight').length,
    notes: all.filter((a) => a.type === 'note').length,
    bookmarks: all.filter((a) => a.type === 'bookmark').length,
    pages: pageSet.size,
  };
}
