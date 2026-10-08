module.exports = {
  root: true,
  env: {
    browser: true,
    es2021: true,
    node: true,
  },
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint', 'react-hooks', 'react-refresh'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:@typescript-eslint/stylistic',
    'plugin:react-hooks/recommended',
  ],
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
  settings: {
    react: {
      version: 'detect',
    },
  },
  rules: {
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    '@typescript-eslint/no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
      },
    ],

    /* === 新增规则 === */

    // 禁止 console.log，但允许 console.warn/error（合理的错误日志）
    'no-console': ['warn', { allow: ['warn', 'error'] }],

    // 强制使用 import type 而非运行时 import
    '@typescript-eslint/consistent-type-imports': [
      'error',
      { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
    ],

    // 警告非空断言 ! 的使用
    '@typescript-eslint/no-non-null-assertion': 'warn',

    // 警告显式 any 类型
    '@typescript-eslint/no-explicit-any': 'warn',
  },
  ignorePatterns: ['dist', 'coverage', 'node_modules'],

  overrides: [
    {
      // 测试文件允许空函数、非空断言（mock 回调与断言惯用写法）
      files: ['**/__tests__/**', '**/*.test.ts', '**/*.test.tsx', 'src/test/**'],
      rules: {
        '@typescript-eslint/no-empty-function': 'off',
        '@typescript-eslint/no-non-null-assertion': 'off',
      },
    },
    {
      // Playwright E2E:与单测同等的宽松规则;playwright.config.ts 一并覆盖
      files: ['e2e/**', 'playwright.config.ts'],
      rules: {
        '@typescript-eslint/no-empty-function': 'off',
        '@typescript-eslint/no-non-null-assertion': 'off',
      },
    },
    {
      // CLI 脚本与构建配置：console 是合法输出方式；一次性数据管道脚本索引语义可信，允许非空断言
      files: [
        'src/data/questions/ExamMineruImporter.ts',
        'src/data/questions/extractAnswersFromMd.ts',
        'src/data/questions/mineruPatternLibrary.ts',
        'src/data/questions/repairExamData.ts',
        'src/data/questions/scanImageAssets.ts',
        'vite.config.ts',
      ],
      rules: {
        'no-console': 'off',
        '@typescript-eslint/no-non-null-assertion': 'off',
      },
    },
  ],
}
