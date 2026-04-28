declare module 'mermaid' {
  const mermaid: {
    initialize: (config: {
      startOnLoad?: boolean;
      theme?: 'default' | 'dark' | 'forest' | 'neutral';
      securityLevel?: 'loose' | 'strict' | 'antiscript';
      mindmap?: { padding: number; useMaxWidth: boolean };
    }) => void;
    render: (id: string, text: string) => Promise<{ svg: string }>;
    version: string;
  };
  export = mermaid;
}
