import { Shield } from 'lucide-react';
import { Link } from 'react-router-dom';

interface PrivacySection {
  id: string;
  title: string;
  body: React.ReactNode;
}

const SECTIONS: PrivacySection[] = [
  {
    id: 'introduction',
    title: '引言',
    body: (
      <p>
        本政策适用于 DayTrack 考研 408 智能刷题平台（以下简称&ldquo;本平台&rdquo;）所提供的全部功能与服务。
        我们深知个人信息对您的重要性，将严格按照法律法规要求，保护您的隐私安全。使用本平台即视为您已阅读并同意本政策。
      </p>
    ),
  },
  {
    id: 'collection',
    title: '信息收集范围',
    body: (
      <ul className="space-y-1.5">
        <li>账号信息：用户名、昵称、密码（仅以 bcrypt 加盐哈希值形式存储，平台无法还原明文）。</li>
        <li>学习数据：练习记录、错题数据、学习进度、答题历史与做题耗时。</li>
        <li>设备信息：浏览器类型、操作系统等用于兼容性适配的基础环境信息。</li>
      </ul>
    ),
  },
  {
    id: 'usage',
    title: '信息用途',
    body: (
      <ul className="space-y-1.5">
        <li>提供个性化学习体验，基于您的练习记录推荐薄弱知识点与复习计划。</li>
        <li>支持学习数据的云端同步，实现多设备间的进度一致性。</li>
        <li>驱动 AI 辅导功能，包括题目解析、知识问答与错题基因诊断。</li>
        <li>进行学习数据分析，生成可视化的学习报告与考频统计。</li>
      </ul>
    ),
  },
  {
    id: 'storage',
    title: '信息存储',
    body: (
      <ul className="space-y-1.5">
        <li>用户账号与同步数据存储在服务器的 SQLite 数据库中。</li>
        <li>练习记录与学习缓存存储在浏览器本地的 IndexedDB 中，支持离线访问。</li>
        <li>JWT Token 存储在浏览器的 localStorage 中，用于维持登录状态。</li>
      </ul>
    ),
  },
  {
    id: 'protection',
    title: '信息保护',
    body: (
      <ul className="space-y-1.5">
        <li>传输加密：所有数据通过 HTTPS 加密传输，防止中间人窃听。</li>
        <li>密码安全：密码使用 bcrypt 算法进行哈希加盐存储，不以明文形式保存。</li>
        <li>身份鉴权：采用 JWT 令牌机制进行接口鉴权，令牌具备有效期限制。</li>
        <li>最小权限：遵循最小权限原则，各服务组件仅访问其职责所需的最少数据。</li>
      </ul>
    ),
  },
  {
    id: 'rights',
    title: '用户权利',
    body: (
      <p>
        您有权访问、修改或删除自己的个人数据。如需行使上述权利，或对数据处理方式有异议，
        可通过站内反馈功能联系管理员，我们将在合理期限内予以响应与处理。
      </p>
    ),
  },
  {
    id: 'third-party',
    title: '第三方服务',
    body: (
      <ul className="space-y-1.5">
        <li>智谱 GLM：提供 AI 问答与题目解析能力，仅传递必要的学习问题文本。</li>
        <li>Jina：提供搜索结果重排序能力，仅传递检索相关的查询与候选片段。</li>
        <li>上述服务仅接收为实现功能所必需的最小数据，不会用于第三方营销目的。</li>
      </ul>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookie 与本地存储',
    body: (
      <ul className="space-y-1.5">
        <li>使用 localStorage 存储登录状态与用户偏好设置。</li>
        <li>使用 IndexedDB 缓存学习数据与题目资源，以支持离线使用。</li>
        <li>本平台不使用任何用于跟踪用户行为的第三方 Cookie。</li>
      </ul>
    ),
  },
  {
    id: 'contact',
    title: '联系方式',
    body: (
      <p>
        如您对本政策有任何疑问、意见或建议，可通过站内反馈功能与我们取得联系，
        我们将尽快为您解答与处理。
      </p>
    ),
  },
];

export function PrivacyPage() {
  return (
    <div
      className="min-h-screen w-screen overflow-y-auto scrollbar-thin"
      style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-ink)' }}
    >
      <div className="max-w-3xl mx-auto px-6 py-12 sm:px-8 sm:py-16">
        {/* Header */}
        <div className="flex flex-col items-center text-center mb-10">
          <div
            className="w-12 h-12 rounded-lg flex items-center justify-center mb-4"
            style={{ backgroundColor: 'var(--color-primary)' }}
          >
            <Shield size={24} className="text-white" />
          </div>
          <h1 className="text-h2 tracking-tight" style={{ color: 'var(--color-ink)' }}>
            隐私政策
          </h1>
          <p className="text-body-sm mt-2" style={{ color: 'var(--color-steel)' }}>
            更新日期：2026 年 7 月
          </p>
        </div>

        {/* Content card */}
        <div className="card-base !p-8 sm:!p-10 space-y-8">
          {SECTIONS.map((section) => (
            <section key={section.id} id={section.id}>
              <h2
                className="text-h5 mb-3"
                style={{ color: 'var(--color-ink)' }}
              >
                {section.title}
              </h2>
              <div
                className="text-body-sm leading-relaxed space-y-2"
                style={{ color: 'var(--color-charcoal)' }}
              >
                {section.body}
              </div>
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="mt-8 text-center">
          <Link
            to="/login"
            className="text-body-sm-medium inline-flex items-center gap-1 transition-opacity hover:opacity-80"
            style={{ color: 'var(--color-primary)' }}
          >
            ← 返回登录
          </Link>
        </div>
      </div>
    </div>
  );
}

export default PrivacyPage;
