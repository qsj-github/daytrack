import { describe, it, expect } from 'vitest';
import { findFocusSubject } from '../KnowledgeGraphPage';

describe('findFocusSubject', () => {
  it('已知节点 id 返回所属 subjectId', () => {
    // co-1 属于 computer-organization => KNOWLEDGE_TREES 里的 wangdao-organization
    expect(findFocusSubject('co-1')).toBe('wangdao-organization');
  });

  it('未知节点 id 返回 null', () => {
    expect(findFocusSubject('ds-nonexistent-xyz')).toBeNull();
  });
});