### 题目：ds-tree-traversal-001
类型：choice
难度：medium
答案：C
科目：wangdao-structures
章节：树与二叉树
图片目录：/exam-images/ds

已知如下二叉树，其**后序遍历**序列是：

![二叉树示意图](/exam-images/ds/tree-postorder.png)

遍历顺序参考下表：

| 遍历方式 | 顺序 | 应用场景 |
| --- | --- | --- |
| 先序遍历 | 根 → 左 → 右 | 表达式前缀 |
| 中序遍历 | 左 → 根 → 右 | 排序输出 |
| 后序遍历 | 左 → 右 → 根 | 表达式后缀 |

C语言实现参考：

```c
void postOrder(TreeNode *root) {
    if (root == NULL) return;
    postOrder(root->left);
    postOrder(root->right);
    printf("%d ", root->val);
}
```

后序遍历的时间复杂度为：

$$
O(n) \\
\text{其中 } n \text{ 为节点总数}
$$

A. a, b, c, d, e
B. e, d, c, b, a
C. c, b, e, d, a
D. a, d, e, b, c

---解析---
后序遍历遵循"左 → 右 → 根"的原则。先递归遍历左子树，再递归遍历右子树，最后访问根节点。从树的结构来看，左子树的叶子节点最先被访问，根节点 a 最后输出。因此遍历结果为 c, b, e, d, a。


### 题目：ds-avl-rotation-001
类型：choice
难度：hard
答案：B
科目：wangdao-structures
章节：平衡二叉树

对如下平衡二叉树执行插入操作，会在哪个节点触发旋转？

![AVL树旋转](/exam-images/ds/avl-rotation.png)

旋转类型判断表：

| 插入位置 | 失衡节点 | 旋转类型 |
| --- | --- | --- |
| LL | 最小不平衡子树 | 右单旋 |
| RR | 最小不平衡子树 | 左单旋 |
| LR | 最小不平衡子树 | 先左后右 |
| RL | 最小不平衡子树 | 先右后左 |

平衡因子计算公式：

$$
\text{BF} = h_{\text{左子树}} - h_{\text{右子树}}
$$

A. 根节点，LL 型旋转
B. 根节点，RL 型旋转
C. 插入节点的父节点，RR 型旋转
D. 不会触发旋转

---解析---
当在右子树的左子树上插入新节点时（RL 型），会破坏平衡二叉树的性质。此时需要先对右子树进行右旋转，再对根节点进行左旋转。因此答案选 B。
