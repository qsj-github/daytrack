import { useEffect, useRef, useState } from 'react';
import { Network } from 'lucide-react';

/**
 * Mermaid 脑图渲染组件
 * 功能：
 * 1. 将 Mermaid 格式的代码渲染为 SVG 脑图
 * 2. 支持深色/浅色主题切换
 *
 * 使用方式：传入 mermaidCode 属性，组件会自动渲染
 * mermaidCode 示例：
 * mindmap
 *   root((主题))
 *     分支1
 *       要点1
 *     分支2
 *       要点2
 */
export function MermaidBlock({ code, className = '' }: { code: string; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains('dark')
  );

  // 监听主题变化
  useEffect(() => {
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === 'class') {
          setIsDark(document.documentElement.classList.contains('dark'));
        }
      });
    });

    observer.observe(document.documentElement, { attributes: true });

    return () => observer.disconnect();
  }, []);

  // 渲染 Mermaid 图
  useEffect(() => {
    if (!code || !containerRef.current) return;

    let mounted = true;

    const renderDiagram = async () => {
      try {
        // 动态加载 mermaid（避免 SSR 问题）
        const mermaid = (await import('mermaid')).default;

        // 初始化 mermaid 配置
        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? 'dark' : 'default',
          mindmap: {
            padding: 20,
            useMaxWidth: true,
          },
          securityLevel: 'loose', // 允许内联脚本
        });

        // 生成唯一 ID
        const id = `mermaid-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

        // 渲染
        const { svg } = await mermaid.render(id, code);

        if (mounted && containerRef.current) {
          containerRef.current.innerHTML = svg;
          setError(null);
        }
      } catch (err) {
        console.error('Mermaid 渲染失败:', err);
        if (mounted) {
          setError('脑图渲染失败');
        }
      }
    };

    renderDiagram();

    return () => {
      mounted = false;
    };
  }, [code, isDark]);

  // 无内容时显示占位
  if (!code) {
    return (
      <div className={`flex items-center justify-center p-8 text-gray-400 ${className}`}>
        <div className="text-center">
          <Network size={32} className="mx-auto mb-2 opacity-50" />
          <p className="text-sm">暂无脑图内容</p>
        </div>
      </div>
    );
  }

  // 渲染错误时显示错误信息
  if (error) {
    return (
      <div className={`flex items-center justify-center p-4 text-red-500 ${className}`}>
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  // 渲染成功，显示 SVG 容器
  return (
    <div
      ref={containerRef}
      className={`overflow-x-auto p-4 bg-gray-50 dark:bg-gray-800 rounded-xl ${className}`}
    />
  );
}
