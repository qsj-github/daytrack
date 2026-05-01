export interface KnowledgePointBlock {
  type: 'heading' | 'paragraph' | 'code' | 'formula' | 'callout' | 'list';
  content: string;
  level?: number;
  language?: string;
  variant?: 'info' | 'warning' | 'tip';
}

export interface KnowledgePoint {
  id: string;
  title: string;
  importance: 'core' | 'important' | 'supplementary';
  content: KnowledgePointBlock[];
  practiceCount: number;
}

export interface KnowledgeSectionNode {
  id: string;
  title: string;
  points: KnowledgePoint[];
}

export interface KnowledgeChapter {
  id: string;
  title: string;
  sections: KnowledgeSectionNode[];
}

export interface KnowledgeTextbook {
  id: string;
  subject: string;
  title: string;
  author: string;
  publisher: string;
  chapters: KnowledgeChapter[];
}
