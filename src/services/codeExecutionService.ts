/**
 * 代码沙盒执行服务
 * 使用 Piston API 执行代码
 */

// ==================== 类型 ====================

export interface CodeExecutionRequest {
  language: string;
  code: string;
  stdin?: string;
}

export interface CodeExecutionResult {
  stdout: string;
  stderr: string;
  code: number;        // 退出码
  signal: string | null;
  output: string;      // stdout + stderr 合并
  success: boolean;
  error?: string;
}

// ==================== 语言支持 ====================

// Piston API 语言 ID 映射
const LANGUAGE_MAP: Record<string, string> = {
  'c': 'c',
  'cpp': 'cpp',
  'java': 'java',
  'python': 'python3',
  'python3': 'python3',
  'javascript': 'javascript',
  'js': 'javascript',
  'go': 'go',
  'rust': 'rust',
  'sql': 'sql',
};

const SUPPORTED_LANGUAGES = Object.keys(LANGUAGE_MAP);

export function getSupportedLanguages(): string[] {
  return SUPPORTED_LANGUAGES;
}

export function normalizeLanguage(lang: string): string {
  return LANGUAGE_MAP[lang.toLowerCase()] || lang.toLowerCase();
}

// ==================== 执行 ====================

/**
 * 使用 Piston API 执行代码
 * 公共端点：https://emkc.org/api/v2/piston/execute
 */
export async function executeCode(request: CodeExecutionRequest): Promise<CodeExecutionResult> {
  const language = normalizeLanguage(request.language);

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30_000);

    const response = await fetch('https://emkc.org/api/v2/piston/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language,
        version: '*',
        files: [{ name: `main.${getExtension(language)}`, content: request.code }],
        stdin: request.stdin || '',
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errText = await response.text();
      return {
        stdout: '',
        stderr: `API 错误 (${response.status}): ${errText}`,
        code: response.status,
        signal: null,
        output: '',
        success: false,
        error: `API 错误: ${response.status}`,
      };
    }

    const data = await response.json();

    // 编译型语言（C/C++/Java 等）编译失败时 run 可能为空，
    // 必须把编译错误信息返回给用户，而不是报告空的失败结果
    const compile = data.compile;
    if (compile && typeof compile.code === 'number' && compile.code !== 0) {
      const stdout = compile.stdout || '';
      const stderr = compile.stderr || '';
      return {
        stdout,
        stderr,
        code: compile.code,
        signal: compile.signal ?? null,
        output: stdout + (stderr ? `\n${stderr}` : ''),
        success: false,
      };
    }

    const run = data.run || {};
    const stdout = run.stdout || '';
    const stderr = run.stderr || '';

    return {
      stdout,
      stderr,
      code: run.code ?? -1,
      signal: run.signal ?? null,
      output: stdout + (stderr ? `\n${stderr}` : ''),
      success: (run.code ?? -1) === 0,
    };
  } catch (err) {
    return {
      stdout: '',
      stderr: '',
      code: -1,
      signal: null,
      output: '',
      success: false,
      error: err instanceof Error ? err.message : '执行失败，请检查网络连接',
    };
  }
}

/**
 * 验证代码输出是否正确（用于编程题判题）
 */
export function verifyOutput(
  actual: string,
  expected: string,
  ignoreWhitespace = true,
): { match: boolean; diff?: string } {
  let a = actual.trim();
  let e = expected.trim();

  if (ignoreWhitespace) {
    a = a.replace(/\s+/g, ' ').trim();
    e = e.replace(/\s+/g, ' ').trim();
  }

  if (a === e) return { match: true };

  return {
    match: false,
    diff: `期望: ${e.slice(0, 200)}\n实际: ${a.slice(0, 200)}`,
  };
}

// ==================== 工具函数 ====================

function getExtension(language: string): string {
  const ext: Record<string, string> = {
    'c': 'c',
    'cpp': 'cpp',
    'java': 'java',
    'python3': 'py',
    'javascript': 'js',
    'go': 'go',
    'rust': 'rs',
    'sql': 'sql',
  };
  return ext[language] || 'txt';
}
