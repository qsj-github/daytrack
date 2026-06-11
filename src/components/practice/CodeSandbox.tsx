/**
 * CodeSandbox — 编程题代码运行沙箱
 * 支持代码编辑、语言选择、运行测试、结果展示
 */
import React, { useState, useCallback } from 'react';
import { Play, Loader2, CheckCircle, XCircle, Clock, Terminal } from 'lucide-react';
import { cn } from '@/utils/cn';
import type { CodeExecutionResult } from '@/services/codeExecutionService';

interface CodeSandboxProps {
  /** 初始代码模板 */
  initialCode?: string;
  /** 支持的编程语言 */
  languages?: string[];
  /** 测试用例 */
  testCases?: Array<{ input: string; expected: string }>;
  /** 运行回调 */
  onRun: (code: string, language: string) => Promise<CodeExecutionResult>;
  /** 提交回调 */
  onSubmit?: (code: string, language: string) => void;
  className?: string;
}

export const CodeSandbox: React.FC<CodeSandboxProps> = ({
  initialCode = '',
  languages = ['python', 'c', 'cpp', 'java'],
  testCases = [],
  onRun,
  onSubmit,
  className,
}) => {
  const [code, setCode] = useState(initialCode);
  const [language, setLanguage] = useState(languages[0] || 'python');
  const [result, setResult] = useState<CodeExecutionResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [activeTab, setActiveTab] = useState<'output' | 'tests'>('output');

  const handleRun = useCallback(async () => {
    setIsRunning(true);
    setResult(null);
    try {
      const res = await onRun(code, language);
      setResult(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '执行失败';
      setResult({ success: false, output: '', stdout: '', stderr: msg, code: 1, signal: null, error: msg });
    } finally {
      setIsRunning(false);
    }
  }, [code, language, onRun]);

  return (
    <div className={cn('flex flex-col rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden', className)}>
      {/* 工具栏 */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center gap-2">
          <Terminal size={14} className="text-gray-400" />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="text-xs font-medium bg-transparent border-none focus:outline-none cursor-pointer"
            style={{ color: 'var(--color-ink, #111)' }}
          >
            {languages.map((lang) => (
              <option key={lang} value={lang}>{lang.toUpperCase()}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleRun}
            disabled={isRunning || !code.trim()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-green-500 text-white hover:bg-green-600 disabled:opacity-40 transition-colors"
          >
            {isRunning ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
            运行
          </button>
          {onSubmit && (
            <button
              onClick={() => onSubmit(code, language)}
              disabled={!code.trim()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-primary-500 text-white hover:bg-primary-600 disabled:opacity-40 transition-colors"
            >
              提交
            </button>
          )}
        </div>
      </div>

      {/* 代码编辑区 */}
      <div className="relative">
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="在此编写代码..."
          spellCheck={false}
          className="w-full h-64 p-4 font-mono text-sm leading-relaxed resize-none focus:outline-none"
          style={{
            backgroundColor: 'var(--color-canvas, #fafafa)',
            color: 'var(--color-ink, #111)',
            border: 'none',
          }}
        />
        {/* 行号装饰 */}
        <div className="absolute top-4 left-1 font-mono text-xs text-gray-300 dark:text-gray-600 select-none pointer-events-none leading-relaxed">
          {code.split('\n').map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
      </div>

      {/* 输出区标签 */}
      <div className="flex items-center border-t border-gray-200 dark:border-gray-700">
        <button
          onClick={() => setActiveTab('output')}
          className={cn(
            'px-4 py-2 text-xs font-medium border-b-2 transition-colors',
            activeTab === 'output'
              ? 'border-primary-500 text-primary-600'
              : 'border-transparent text-gray-400 hover:text-gray-600'
          )}
        >
          输出
        </button>
        {testCases.length > 0 && (
          <button
            onClick={() => setActiveTab('tests')}
            className={cn(
              'px-4 py-2 text-xs font-medium border-b-2 transition-colors',
              activeTab === 'tests'
                ? 'border-primary-500 text-primary-600'
                : 'border-transparent text-gray-400 hover:text-gray-600'
            )}
          >
            测试用例 ({testCases.length})
          </button>
        )}
        {result && (
          <div className="ml-auto pr-3 flex items-center gap-2 text-xs">
            {result.success ? (
              <span className="flex items-center gap-1 text-green-600"><CheckCircle size={12} /> 通过</span>
            ) : (
              <span className="flex items-center gap-1 text-red-500"><XCircle size={12} /> 失败</span>
            )}
            <span className="text-gray-400">退出码 {result.code}</span>
          </div>
        )}
      </div>

      {/* 输出内容 */}
      <div className="h-40 overflow-y-auto p-4 font-mono text-xs" style={{ backgroundColor: 'var(--color-canvas, #fafafa)' }}>
        {activeTab === 'output' ? (
          isRunning ? (
            <div className="flex items-center gap-2 text-gray-400">
              <Loader2 size={12} className="animate-spin" />
              运行中...
            </div>
          ) : result ? (
            <div>
              {result.error ? (
                <pre className="text-red-500 whitespace-pre-wrap">{result.error}</pre>
              ) : (
                <pre className="whitespace-pre-wrap" style={{ color: 'var(--color-ink, #111)' }}>{result.output}</pre>
              )}
            </div>
          ) : (
            <span className="text-gray-400">点击「运行」执行代码</span>
          )
        ) : (
          <div className="space-y-2">
            {testCases.map((tc, i) => (
              <div key={i} className="p-2 rounded-md border border-gray-100 dark:border-gray-800">
                <div className="text-[10px] text-gray-400 mb-1">测试 {i + 1}</div>
                <div className="text-xs">
                  <span className="text-gray-400">输入: </span>
                  <span style={{ color: 'var(--color-ink, #111)' }}>{tc.input}</span>
                </div>
                <div className="text-xs">
                  <span className="text-gray-400">期望: </span>
                  <span style={{ color: 'var(--color-ink, #111)' }}>{tc.expected}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
