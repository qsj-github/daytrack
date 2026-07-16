declare module 'mermaid' {
  export interface MermaidConfig {
    startOnLoad?: boolean;
    theme?: 'default' | 'dark' | 'forest' | 'neutral';
    securityLevel?: 'loose' | 'strict' | 'antiscript' | 'sandbox';
    secure?: string[] | boolean;
    htmlLabels?: boolean;
    deterministicIds?: boolean;
    flowchart?: Record<string, unknown>;
    mindmap?: { padding?: number; useMaxWidth?: boolean; htmlLabels?: boolean };
  }
  const mermaid: {
    initialize: (config: MermaidConfig) => void;
    render: (id: string, text: string) => Promise<{ svg: string; bindFunctions?: (element: Element) => void }>;
    parse: (text: string) => Promise<boolean>;
    version: string;
  };
  export = mermaid;
}
