/**
 * RAG 用户行为感知 + 动态权重调整
 *
 * 功能：
 * 1. 追踪用户搜索历史、错题记录、收藏内容
 * 2. 构建用户兴趣画像（知识点偏好、难度偏好）
 * 3. 根据用户画像调整检索权重
 * 4. 高频内容自动升温、冷门内容降权
 *
 * 存储：使用 localStorage（轻量级，无需后端）
 */

const BEHAVIOR_KEY = 'daytrack_rag_behavior';
const PROFILE_KEY = 'daytrack_user_profile';

export interface BehaviorEvent {
  itemId: string;
  action: 'click' | 'view' | 'search' | 'correct' | 'wrong';
  timestamp: number;
  subject?: string;
  chapter?: string;
}

export interface UserProfile {
  subjectFrequency: Record<string, number>;
  chapterFrequency: Record<string, number>;
  difficultyDistribution: Record<string, number>;
  recentSearches: string[];
  hotTopics: string[];
}

function getBehaviorLog(): BehaviorEvent[] {
  try {
    return JSON.parse(localStorage.getItem(BEHAVIOR_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveBehaviorLog(events: BehaviorEvent[]) {
  const trimmed = events.slice(-500);
  localStorage.setItem(BEHAVIOR_KEY, JSON.stringify(trimmed));
}

/**
 * 记录用户行为事件
 */
export function trackBehavior(event: Omit<BehaviorEvent, 'timestamp'>) {
  const log = getBehaviorLog();
  log.push({ ...event, timestamp: Date.now() });
  saveBehaviorLog(log);
}

/**
 * 获取内容热度加成（0 ~ 0.3）
 * 高频交互的内容在 RAG 检索中排名更靠前
 */
export function getPopularityBoost(itemId: string): number {
  const log = getBehaviorLog();
  const recentLogs = log.filter(e => e.timestamp > Date.now() - 30 * 24 * 60 * 60 * 1000);

  let score = 0;
  for (const event of recentLogs) {
    if (event.itemId !== itemId) continue;
    switch (event.action) {
      case 'click': score += 2; break;
      case 'view': score += 1; break;
      case 'search': score += 3; break;
      case 'correct': score += 1; break;
      case 'wrong': score += 4; break;
    }
  }
  return Math.min(score / 50, 0.3);
}

/**
 * 构建用户兴趣画像
 */
export function buildUserProfile(): UserProfile {
  const log = getBehaviorLog();
  const recentLogs = log.filter(e => e.timestamp > Date.now() - 30 * 24 * 60 * 60 * 1000);

  const subjectFrequency: Record<string, number> = {};
  const chapterFrequency: Record<string, number> = {};
  const difficultyDistribution: Record<string, number> = { easy: 0, medium: 0, hard: 0 };
  const searchQueries: string[] = [];
  const topicClicks: Record<string, number> = {};

  for (const event of recentLogs) {
    if (event.subject) {
      subjectFrequency[event.subject] = (subjectFrequency[event.subject] || 0) + 1;
    }
    if (event.chapter) {
      chapterFrequency[event.chapter] = (chapterFrequency[event.chapter] || 0) + 1;
    }
    if (event.action === 'search') {
      searchQueries.push(event.itemId);
    }
    if (event.action === 'wrong') {
      topicClicks[event.itemId] = (topicClicks[event.itemId] || 0) + 1;
    }
  }

  const hotTopics = Object.entries(topicClicks)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 10)
    .map(([id]) => id);

  return {
    subjectFrequency,
    chapterFrequency,
    difficultyDistribution,
    recentSearches: searchQueries.slice(-20),
    hotTopics,
  };
}

/**
 * 根据用户画像调整检索权重
 *
 * 原始 score × 用户偏好系数 = 最终 score
 * 系数范围：0.8 ~ 1.5（不会过度偏离原始排序）
 */
export function applyProfileBoost(
  itemId: string,
  baseScore: number,
  metadata?: { subject?: string; chapter?: string }
): number {
  const profile = buildUserProfile();
  let boost = 1.0;

  if (metadata?.subject && profile.subjectFrequency[metadata.subject]) {
    const freq = profile.subjectFrequency[metadata.subject];
    const maxFreq = Math.max(...Object.values(profile.subjectFrequency), 1);
    boost *= 1 + (freq / maxFreq) * 0.3;
  }

  if (metadata?.chapter && profile.chapterFrequency[metadata.chapter]) {
    const freq = profile.chapterFrequency[metadata.chapter];
    const maxFreq = Math.max(...Object.values(profile.chapterFrequency), 1);
    boost *= 1 + (freq / maxFreq) * 0.2;
  }

  const popularityBoost = getPopularityBoost(itemId);
  boost += popularityBoost;

  return baseScore * Math.min(boost, 1.5);
}

/**
 * 生成搜索建议（基于历史搜索 + 热门话题）
 */
export function getSearchSuggestions(query: string): string[] {
  const profile = buildUserProfile();
  const allSuggestions = [...new Set([...profile.recentSearches, ...profile.hotTopics])];

  if (!query.trim()) {
    return allSuggestions.slice(0, 5);
  }

  const lowerQuery = query.toLowerCase();
  return allSuggestions
    .filter(s => s.toLowerCase().includes(lowerQuery))
    .slice(0, 5);
}

/**
 * 清除行为数据（隐私合规）
 */
export function clearBehaviorData() {
  localStorage.removeItem(BEHAVIOR_KEY);
  localStorage.removeItem(PROFILE_KEY);
}
