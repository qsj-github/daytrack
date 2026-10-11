/**
 * AdminKnowledgePanel（知识节点 CRUD）回归测试。
 * 覆盖：树形渲染与展开、新增（level 随父推导 + 重复 node_id 400 容错）、
 * 重命名、删除确认、孤儿节点标注（删除不级联）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import toast from 'react-hot-toast';
import { AdminKnowledgePanel } from '../admin/AdminKnowledgePanel';
import { api } from '@/services/api';
import type { AdminKnowledgeNodeRow } from '@/types';

vi.mock('@/services/api');
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

function row(overrides: Partial<AdminKnowledgeNodeRow> = {}): AdminKnowledgeNodeRow {
  return {
    id: 'ds-root',
    subject: '数据结构',
    label: '数据结构',
    parent_id: null,
    level: 0,
    chapter: null,
    ...overrides,
  };
}

const TREE: AdminKnowledgeNodeRow[] = [
  row(),
  row({ id: 'ds-tree', label: '树', parent_id: 'ds-root', level: 1 }),
  row({ id: 'ds-binary-tree', label: '二叉树', parent_id: 'ds-tree', level: 2, chapter: '第 5 章' }),
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.mocked(api.getKnowledgeTree).mockResolvedValue(TREE);
});

describe('AdminKnowledgePanel 树形渲染', () => {
  it('默认只展开根层，点击展开后显示子节点', async () => {
    render(<AdminKnowledgePanel />);

    expect(await screen.findByText('数据结构')).toBeInTheDocument();
    expect(screen.queryByText('树')).toBeNull(); // 子节点默认收起

    fireEvent.click(screen.getByRole('button', { name: '展开 数据结构' }));
    expect(screen.getByText('树')).toBeInTheDocument();
    expect(screen.queryByText('二叉树')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '展开 树' }));
    expect(screen.getByText('二叉树')).toBeInTheDocument();
    expect(screen.getByText('第 5 章')).toBeInTheDocument();
  });

  it('父节点缺失的孤儿行在根层标注（删除不级联的可见性兜底）', async () => {
    vi.mocked(api.getKnowledgeTree).mockResolvedValue([
      row({ id: 'orphan-1', label: '孤儿节点', parent_id: 'gone-parent', level: 2 }),
    ]);
    render(<AdminKnowledgePanel />);

    expect(await screen.findByText('孤儿节点')).toBeInTheDocument();
    expect(screen.getByText('孤儿')).toBeInTheDocument();
  });
});

describe('AdminKnowledgePanel 新增节点', () => {
  it('选择父节点后 level 自动推导，提交 payload 完整', async () => {
    vi.mocked(api.createKnowledgeNode).mockResolvedValue({ status: 'success', node_id: 'ds-heap' });
    render(<AdminKnowledgePanel />);

    fireEvent.click(await screen.findByRole('button', { name: /新增节点/ }));
    fireEvent.change(screen.getByPlaceholderText('全局唯一，如 ds-binary-tree'), { target: { value: 'ds-heap' } });
    fireEvent.change(screen.getByPlaceholderText('如 二叉树'), { target: { value: '堆' } });
    // 父节点选"树"（level 1）→ level 自动为 2
    fireEvent.change(screen.getByRole('combobox', { name: '新节点父节点' }), { target: { value: 'ds-tree' } });
    expect(screen.getByText('层级：2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '创建' }));

    await waitFor(() => expect(api.createKnowledgeNode).toHaveBeenCalledWith({
      subject: '数据结构',
      node_id: 'ds-heap',
      label: '堆',
      parent_id: 'ds-tree',
      level: 2,
      chapter: null,
    }));
    expect(toast.success).toHaveBeenCalledWith('已创建节点 堆');
  });

  it('重复 node_id（后端 400 detail）时 toast 错误且不重置表单', async () => {
    vi.mocked(api.createKnowledgeNode).mockRejectedValue(new Error('Node ID already exists'));
    render(<AdminKnowledgePanel />);

    fireEvent.click(await screen.findByRole('button', { name: /新增节点/ }));
    fireEvent.change(screen.getByPlaceholderText('全局唯一，如 ds-binary-tree'), { target: { value: 'ds-tree' } });
    fireEvent.change(screen.getByPlaceholderText('如 二叉树'), { target: { value: '重复节点' } });
    fireEvent.click(screen.getByRole('button', { name: '创建' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Node ID already exists'));
    expect(screen.getByPlaceholderText('全局唯一，如 ds-binary-tree')).toHaveValue('ds-tree'); // 表单保留
  });
});

describe('AdminKnowledgePanel 重命名与删除', () => {
  it('重命名：弹窗输入后保存调用 renameKnowledgeNode', async () => {
    vi.mocked(api.renameKnowledgeNode).mockResolvedValue({ status: 'success' });
    render(<AdminKnowledgePanel />);

    fireEvent.click(await screen.findByRole('button', { name: '重命名 数据结构' }));
    const input = screen.getByLabelText('新名称');
    fireEvent.change(input, { target: { value: '数据结构（2026）' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(api.renameKnowledgeNode).toHaveBeenCalledWith('ds-root', '数据结构（2026）'));
    expect(toast.success).toHaveBeenCalledWith('已重命名');
  });

  it('删除：confirm 后调用 deleteKnowledgeNode', async () => {
    vi.mocked(api.deleteKnowledgeNode).mockResolvedValue({ status: 'success' });
    render(<AdminKnowledgePanel />);

    fireEvent.click(await screen.findByRole('button', { name: '删除 数据结构' }));

    await waitFor(() => expect(api.deleteKnowledgeNode).toHaveBeenCalledWith('ds-root'));
    expect(window.confirm).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('已删除节点 数据结构');
  });
});
