import { useEffect, useState } from 'react';
import { Key, CheckCircle, X, Eye, EyeOff, Loader2, RefreshCw, Braces, Cpu, Sparkles, User, LogIn, LogOut, Crown, Gift } from 'lucide-react';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAuthStore } from '../store/useAuthStore';
import { api } from '../services/api';
import { type AIProvider, type CustomApiFormat } from '../types';

const PROVIDER_OPTIONS: { value: AIProvider; label: string; models: string[]; official: boolean }[] = [
  {
    value: 'claude',
    label: 'Claude (官方)',
    models: ['claude-sonnet-4-20250514', 'claude-opus-4-20250514', 'claude-haiku-4-20250514'],
    official: true,
  },
  {
    value: 'openai',
    label: 'OpenAI (官方)',
    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo'],
    official: true,
  },
  {
    value: 'custom',
    label: '自定义网关',
    models: [],
    official: false,
  },
];

const FORMAT_OPTIONS: { value: CustomApiFormat; label: string; desc: string; icon: typeof Braces }[] = [
  {
    value: 'openai',
    label: 'OpenAI 兼容',
    desc: '/chat/completions 端点 · Bearer 认证 — 适用 DeepSeek、通义千问、GLM、nextapi.store 等',
    icon: Braces,
  },
  {
    value: 'anthropic',
    label: 'Anthropic 兼容',
    desc: '/messages 端点 · x-api-key 认证 — 适用 Anthropic 代理/网关、Claude 中转服务等',
    icon: Cpu,
  },
];

export function SettingsPage() {
  const { settings, fetchSettings, updateSettings, testAIConnection, fetchAvailableModels } = useSettingsStore();
  const { currentUser, isAuthenticated, isPaid, token, isLoading: authLoading, syncLogin, syncRegister, logout, checkPaymentStatus } = useAuthStore();

  const [showApiKey, setShowApiKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<'success' | 'error' | null>(null);

  const [provider, setProvider] = useState<AIProvider>('claude');
  const [apiKey, setApiKey] = useState('');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customFormat, setCustomFormat] = useState<CustomApiFormat>('openai');
  const [model, setModel] = useState('');
  const [corsProxyUrl, setCorsProxyUrl] = useState('');
  const [siliconFlowApiKey, setSiliconFlowApiKey] = useState('');
  const [deepseekApiKey, setDeepseekApiKey] = useState('');

  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [isFetchingModels, setIsFetchingModels] = useState(false);

  // Auth form state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [activationResult, setActivationResult] = useState<string | null>(null);

  // 组件挂载时加载设置
  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  // 当 settings 加载完成后，同步到表单状态
  useEffect(() => {
    if (settings) {
      setProvider(settings.aiProvider);
      setApiKey(settings.aiApiKey);
      setCustomBaseUrl(settings.aiCustomBaseUrl || '');
      setCustomFormat(settings.aiCustomFormat || 'openai');
      setModel(settings.aiModel || '');
      setCorsProxyUrl(settings.corsProxyUrl || '');
      setSiliconFlowApiKey(settings.siliconFlowApiKey || '');
      setDeepseekApiKey(settings.deepseekApiKey || '');
    }
  }, [settings]);

  /**
   * 保存设置
   * 将表单数据更新到 IndexedDB
   */
  const handleSave = async () => {
    await updateSettings({
      aiProvider: provider,
      aiApiKey: apiKey,
      aiCustomBaseUrl: customBaseUrl || undefined,
      aiCustomFormat: customFormat,
      aiModel: model || undefined,
      corsProxyUrl: corsProxyUrl || undefined,
      siliconFlowApiKey: siliconFlowApiKey || undefined,
      deepseekApiKey: deepseekApiKey || undefined,
    });
    setTestResult(null);
  };

  const getOverrides = () => ({
    aiProvider: provider,
    aiApiKey: apiKey,
    aiCustomBaseUrl: customBaseUrl || undefined,
    aiCustomFormat: customFormat,
    aiModel: model || undefined,
    corsProxyUrl: corsProxyUrl || undefined,
  });

  const handleTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    const overrides = getOverrides();
    const success = await testAIConnection(overrides);
    setTestResult(success ? 'success' : 'error');
    setIsTesting(false);

    // 连接成功后自动拉取模型列表
    if (success ) {
      setAvailableModels([]);
      setIsFetchingModels(true);
      const models = await fetchAvailableModels(overrides);
      if (models.length > 0) {
        setAvailableModels(models);
        if (!models.includes(model)) {
          setModel(models[0]);
        }
      }
      setIsFetchingModels(false);
    }
  };

  /**
   * 手动拉取模型列表
   */
  const handleFetchModels = async () => {
    setIsFetchingModels(true);
    setAvailableModels([]);
    const overrides = getOverrides();
    const models = await fetchAvailableModels(overrides);
    if (models.length > 0) {
      setAvailableModels(models);
      if (!models.includes(model)) {
        setModel(models[0]);
      }
    }
    setIsFetchingModels(false);
  };

  // 获取当前选中提供商的配置
  const selectedProvider = PROVIDER_OPTIONS.find(p => p.value === provider);
  const isOfficial = selectedProvider?.official ?? true;

  return (
    <div className="max-w-2xl mx-auto p-8 space-y-6">
      {/* 页面标题 */}
      <div className="mb-8">
        <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">设置</h2>
        <p className="text-sm text-gray-400 mt-1">配置应用偏好和外部服务连接</p>
      </div>

      {/* ========== AI 助手配置区块 ========== */}
      <section className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-gray-800 shadow-sm space-y-5">
        {/* 区块标题 */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/30 rounded-xl flex items-center justify-center">
            <Key size={20} className="text-primary-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">AI 助手</h3>
            <p className="text-xs text-gray-400">配置 AI 服务以启用智能总结功能</p>
          </div>
        </div>

        {/* ── 提供商选择 ── */}
        <div>
          <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2">AI 提供商</label>
          <div className="grid grid-cols-3 gap-2">
            {PROVIDER_OPTIONS.map(p => (
              <button
                key={p.value}
                onClick={() => {
                  setProvider(p.value);
                  setModel(p.models[0] || '');
                  setAvailableModels([]);
                }}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                  provider === p.value
                    ? 'bg-primary-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── API Key ── */}
        <div>
          <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2">
            API Key <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <input
              type={showApiKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
              className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowApiKey(!showApiKey)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        {/* ── 自定义网关：Base URL + 格式选择 ── */}
        {!isOfficial && (
          <>
            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2">
                API Base URL <span className="text-red-500">*</span>
              </label>
              <input
                type="url"
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                placeholder="https://api.nextapi.store/v1"
                className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
              />
              <p className="text-[10px] text-gray-400 mt-1">
                大多数 API 网关使用 /v1 路径前缀（如 api.nextapi.store<b>/v1</b>），系统会自动补全
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-3">API 格式</label>
              <div className="space-y-2">
                {FORMAT_OPTIONS.map(f => {
                  const Icon = f.icon;
                  const selected = customFormat === f.value;
                  return (
                    <button
                      key={f.value}
                      type="button"
                      onClick={() => {
                        setCustomFormat(f.value);
                        setAvailableModels([]);
                        setModel('');
                      }}
                      className={`w-full flex items-start gap-3 p-3 rounded-xl border text-left transition-all ${
                        selected
                          ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                          : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                      }`}
                    >
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        selected
                          ? 'bg-primary-500 text-white'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
                      }`}>
                        <Icon size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className={`text-sm font-bold ${selected ? 'text-primary-700 dark:text-primary-300' : 'text-gray-700 dark:text-gray-300'}`}>
                          {f.label}
                        </span>
                        <p className="text-[10px] text-gray-400 mt-0.5 leading-relaxed">{f.desc}</p>
                      </div>
                      {selected && (
                        <span className="w-2 h-2 rounded-full bg-primary-500 shrink-0 mt-2" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* ── 模型选择 ── */}
        <div>
          <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2">模型名称</label>
          <div className="flex gap-2">
            {isOfficial && selectedProvider?.models.length ? (
              // 官方提供商：下拉框 + 拉取按钮
              <>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="flex-1 px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                >
                  {(availableModels.length > 0 ? availableModels : selectedProvider.models).map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <button
                  onClick={handleFetchModels}
                  disabled={isFetchingModels || !apiKey}
                  className="flex items-center gap-1.5 px-3 py-2.5 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-xs font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shrink-0"
                  title="拉取可用模型列表"
                >
                  <RefreshCw size={14} className={isFetchingModels ? 'animate-spin' : ''} />
                  拉取
                </button>
              </>
            ) : (
              // 自定义网关：文本输入框 + 拉取按钮
              <>
                {availableModels.length > 0 ? (
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="flex-1 px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                  >
                    {availableModels.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="gpt-4o / deepseek-chat / claude-sonnet-4-20250514 等"
                    className="flex-1 px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                  />
                )}
                <button
                  onClick={handleFetchModels}
                  disabled={isFetchingModels || !apiKey || !customBaseUrl}
                  className="flex items-center gap-1.5 px-3 py-2.5 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-xs font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shrink-0"
                  title="拉取可用模型列表"
                >
                  <RefreshCw size={14} className={isFetchingModels ? 'animate-spin' : ''} />
                  拉取
                </button>
              </>
            )}
          </div>
          <p className="text-[10px] text-gray-400 mt-1">
            {availableModels.length > 0
              ? `已拉取 ${availableModels.length} 个可用模型，点击下拉框选择`
              : !isOfficial
                ? '输入模型名称，或填写 Base URL 和 API Key 后测试连接自动拉取'
                : '选择模型，或点击拉取获取最新模型列表'}
          </p>
        </div>

        {/* ── CORS 代理 ── */}
        <div>
          <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2">
            CORS 代理地址 <span className="text-gray-400 font-normal">(可选)</span>
          </label>
          <input
            type="url"
            value={corsProxyUrl}
            onChange={(e) => setCorsProxyUrl(e.target.value)}
            placeholder="https://cors-proxy.example.com"
            className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
          />
          <p className="text-[10px] text-gray-400 mt-1">
            用于解决浏览器跨域问题。推荐使用 cors-anywhere 或 allorigins。
          </p>
        </div>

        {/* ── 智能答疑 API（纯前端 RAG）── */}
        <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-2 mb-4">
            <Sparkles size={14} className="text-emerald-500" />
            <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400">智能答疑 API（纯前端 RAG · 可选配置）</h4>
            <span className="px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold rounded">免费额度</span>
          </div>
          <p className="text-[10px] text-gray-400 mb-4 leading-relaxed">
            配置后可在刷题页面使用「AI 智能答疑」功能（Embedding + LLM 全部走前端，零服务器负担）。<br />
            <span className="text-amber-500">两项都要填才能使用</span>，每个服务均可免费注册。
          </p>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5">
                SiliconFlow API Key <span className="text-gray-400 font-normal">（BGE-M3 Embedding · 免费 2000次/天）</span>
              </label>
              <input
                type="password"
                value={siliconFlowApiKey}
                onChange={(e) => setSiliconFlowApiKey(e.target.value)}
                placeholder="sk-xxxxxxxxxxxx"
                className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
              />
              <p className="text-[10px] text-gray-400 mt-1">
                注册地址: <a href="https://cloud.siliconflow.cn" target="_blank" rel="noopener" className="text-primary-500 underline">cloud.siliconflow.cn</a> · 注册后在 API 管理页面获取 Key
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5">
                DeepSeek API Key <span className="text-gray-400 font-normal">（Chat 生成 · 免费 10元额度）</span>
              </label>
              <input
                type="password"
                value={deepseekApiKey}
                onChange={(e) => setDeepseekApiKey(e.target.value)}
                placeholder="sk-xxxxxxxxxxxx"
                className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
              />
              <p className="text-[10px] text-gray-400 mt-1">
                注册地址: <a href="https://platform.deepseek.com" target="_blank" rel="noopener" className="text-primary-500 underline">platform.deepseek.com</a> · 注册送 10元额度，够用很久
              </p>
            </div>
          </div>
        </div>

        {/* ── 操作按钮 ── */}
        <div className="flex items-center gap-3 pt-2">
          <button
            onClick={handleSave}
            className="px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-all hover:scale-105"
          >
            保存设置
          </button>
          <button
            onClick={handleTest}
            disabled={isTesting || !apiKey}
            className="flex items-center gap-2 px-6 py-2.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-sm font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            {isTesting ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                测试中...
              </>
            ) : (
              '测试连接'
            )}
          </button>
          {testResult === 'success' && (
            <span className="flex items-center gap-1 text-sm text-green-600">
              <CheckCircle size={14} /> 连接成功
            </span>
          )}
          {testResult === 'error' && (
            <span className="flex items-center gap-1 text-sm text-red-500">
              <X size={14} /> 连接失败
            </span>
          )}
        </div>
      </section>

      {/* ========== 账户管理区块 ========== */}
      <section className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-gray-800 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900/30 rounded-xl flex items-center justify-center">
            <User size={20} className="text-amber-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">账户 & 付费</h3>
            <p className="text-xs text-gray-400">云同步与付费功能</p>
          </div>
        </div>

        {isAuthenticated && token ? (
          <>
            <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800/50 rounded-2xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gradient-to-br from-amber-400 to-orange-600 rounded-xl flex items-center justify-center text-white font-bold text-sm">
                  {currentUser?.username?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div>
                  <p className="text-sm font-bold text-gray-900 dark:text-gray-100">{currentUser?.username}</p>
                  <p className="text-xs text-gray-400">
                    {isPaid ? '✅ 付费用户' : '🔓 免费用户'}
                    {isPaid && currentUser?.id && (
                      <button onClick={checkPaymentStatus} className="ml-2 text-[10px] text-primary-500 underline">刷新状态</button>
                    )}
                  </p>
                </div>
              </div>
              <button onClick={logout} className="flex items-center gap-1.5 px-3 py-2 bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400 text-xs font-bold rounded-xl hover:bg-gray-300 dark:hover:bg-gray-600 transition-all">
                <LogOut size={12} /> 退出
              </button>
            </div>

            {!isPaid && (
              <div className="p-4 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 rounded-2xl border border-amber-200 dark:border-amber-800">
                <div className="flex items-center gap-2 mb-3">
                  <Crown size={16} className="text-amber-500" />
                  <h4 className="text-sm font-bold text-amber-700 dark:text-amber-300">升级到付费版</h4>
                </div>
                <p className="text-xs text-amber-600 dark:text-amber-400 mb-3">解锁无限刷题、无限错题本、AI 无限解析</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={activationCode}
                    onChange={(e) => setActivationCode(e.target.value)}
                    placeholder="输入激活码"
                    className="flex-1 px-3 py-2 bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <button
                    onClick={async () => {
                      try {
                        const res = await api.post<{ success: boolean; paid_until: string }>('/api/payment/activate', { code: activationCode });
                        if (res.success) {
                          setActivationResult('激活成功！到期日: ' + res.paid_until);
                          checkPaymentStatus();
                        }
                      } catch (err) {
                        setActivationResult('激活失败: ' + (err instanceof Error ? err.message : '未知错误'));
                      }
                    }}
                    disabled={!activationCode}
                    className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 disabled:from-gray-300 disabled:to-gray-300 text-white text-xs font-bold rounded-xl transition-all disabled:cursor-not-allowed shadow-sm"
                  >
                    <Gift size={14} className="inline mr-1" />激活
                  </button>
                </div>
                {activationResult && (
                  <p className={`text-xs mt-2 ${activationResult.includes('成功') ? 'text-green-600' : 'text-red-500'}`}>
                    {activationResult}
                  </p>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <div className="flex gap-2">
              <button
                onClick={() => setAuthMode('login')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${authMode === 'login' ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'}`}
              >
                登录
              </button>
              <button
                onClick={() => setAuthMode('register')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${authMode === 'register' ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'}`}
              >
                注册
              </button>
            </div>

            <input
              type="text"
              value={authUsername}
              onChange={(e) => setAuthUsername(e.target.value)}
              placeholder="用户名"
              className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <input
              type="password"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="密码（至少 6 位）"
              className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              onClick={async () => {
                const fn = authMode === 'login' ? syncLogin : syncRegister;
                await fn(authUsername, authPassword);
                setAuthUsername('');
                setAuthPassword('');
              }}
              disabled={authLoading || !authUsername || !authPassword}
              className="w-full py-2.5 bg-primary-600 hover:bg-primary-700 disabled:from-gray-300 disabled:to-gray-300 text-white text-sm font-bold rounded-xl transition-all disabled:cursor-not-allowed shadow-sm"
            >
              {authLoading ? (
                <span className="flex items-center justify-center gap-2"><Loader2 size={14} className="animate-spin" />处理中...</span>
              ) : (
                <span className="flex items-center justify-center gap-2"><LogIn size={14} />{authMode === 'login' ? '登录' : '注册'}</span>
              )}
            </button>
            <p className="text-[10px] text-gray-400 text-center">
              登录后可同步错题数据到云端，多设备共享
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
