export interface RAGDocument {
  id: string;
  text: string;
  metadata: RAGDocumentMetadata;
}

export interface RAGDocumentMetadata {
  source: 'textbook' | 'question' | 'knowledge';
  subject?: string;
  chapter?: string;
  nodeId?: string;
  [key: string]: string | number | boolean | undefined;
}

export interface RAGSearchResult {
  id: string;
  score: number;
  text: string;
  metadata: RAGDocumentMetadata;
}

export interface RAGSearchOptions {
  collection?: string;
  topK?: number;
  filter?: Record<string, unknown>;
  useCache?: boolean;
}

export interface RAGContext {
  knowledge: string[];
  textbook: string[];
  questions: string[];
  combined: string;
}

export interface RAGConfig {
  baseUrl: string;
  cacheEnabled: boolean;
  cacheTTL: number;
  maxRetries: number;
  timeout: number;
}

export interface RAGSearchHook {
  results: RAGSearchResult[];
  loading: boolean;
  error: string | null;
  search: (query: string, options?: RAGSearchOptions) => Promise<void>;
  abort: () => void;
}

export interface RAGContextHook {
  context: RAGContext | null;
  loading: boolean;
  error: string | null;
  retrieve: (query: string, subject?: string) => Promise<void>;
}
