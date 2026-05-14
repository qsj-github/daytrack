/**
 * BM25 关键词检索引擎（纯前端实现）
 *
 * 核心作用：弥补向量检索在「专有名词/缩写/精确匹配」上的短板。
 * 与向量检索配合使用（RRF 融合），兼顾语义理解和关键词命中。
 *
 * BM25 公式：
 *   score(D,Q) = Σ IDF(q) · tf·(k₁+1) / (tf + k₁·(1 - b + b·|D|/avgdl))
 */

const K1 = 1.5;
const B = 0.75;

export interface Bm25Doc {
  id: string;
  terms: Map<string, number>;
  length: number;
}

export interface Bm25Index {
  docs: Bm25Doc[];
  avgDocLen: number;
  totalDocs: number;
  df: Map<string, number>;
}

/**
 * 分词器：中文双字组（bigram）+ 英文原词
 * @example tokenize('FCFS 调度') → ['fcfs', '调度']
 */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  const segments = text.match(/[\u4e00-\u9fff]+|[a-zA-Z0-9]+/g) || [];

  for (const seg of segments) {
    if (/^[\u4e00-\u9fff]+$/.test(seg)) {
      for (let i = 0; i < seg.length - 1; i++) {
        tokens.push(seg.slice(i, i + 2));
      }
      if (seg.length === 1) tokens.push(seg);
    } else {
      tokens.push(seg.toLowerCase());
    }
  }
  return tokens;
}

/**
 * 构建 BM25 索引
 */
export function buildIndex(entries: { id: string; content: string }[]): Bm25Index {
  const docs: Bm25Doc[] = [];
  const df = new Map<string, number>();
  let totalLength = 0;

  for (const entry of entries) {
    const tokens = tokenize(entry.content);
    const terms = new Map<string, number>();

    for (const t of tokens) {
      terms.set(t, (terms.get(t) || 0) + 1);
    }

    const length = tokens.length;
    totalLength += length;

    for (const term of terms.keys()) {
      df.set(term, (df.get(term) || 0) + 1);
    }
    docs.push({ id: entry.id, terms, length });
  }

  return {
    docs,
    avgDocLen: docs.length > 0 ? totalLength / docs.length : 0,
    totalDocs: docs.length,
    df,
  };
}

/**
 * 计算 IDF（逆文档频率）
 * IDF(q) = ln(1 + (N - df(q) + 0.5) / (df(q) + 0.5))
 */
function idf(df: number, totalDocs: number): number {
  return Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
}

function scoreDoc(queryTokens: string[], doc: Bm25Doc, index: Bm25Index): number {
  let score = 0;
  for (const term of queryTokens) {
    const tf = doc.terms.get(term) || 0;
    if (tf === 0) continue;

    const docFreq = index.df.get(term) || 0;
    const idfValue = idf(docFreq, index.totalDocs);
    const numerator = tf * (K1 + 1);
    const denominator = tf + K1 * (1 - B + B * (doc.length / index.avgDocLen));
    score += idfValue * (numerator / denominator);
  }
  return score;
}

/**
 * BM25 搜索
 */
export function searchBm25(query: string, index: Bm25Index, topK: number = 5): { id: string; score: number }[] {
  if (index.docs.length === 0) return [];

  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return [];

  return index.docs
    .map((doc) => ({ id: doc.id, score: scoreDoc(queryTokens, doc, index) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * RRF（Reciprocal Rank Fusion）融合排序
 * 将多路检索结果合并为统一列表，同时命中者排名自然靠前。
 *
 * score = Σ 1 / (k + rank)
 */
export function rrfFusion(
  results: { id: string; score: number }[][],
  k: number = 60,
  topK: number = 3
): { id: string; score: number }[] {
  const fused = new Map<string, number>();

  for (const rankedList of results) {
    for (let rank = 0; rank < rankedList.length; rank++) {
      const item = rankedList[rank];
      const current = fused.get(item.id) || 0;
      fused.set(item.id, current + 1 / (k + rank + 1));
    }
  }

  return [...fused.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
