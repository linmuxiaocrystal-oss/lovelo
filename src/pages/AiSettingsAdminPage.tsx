import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Globe, KeyRound, Sparkles, Trash2, Wifi } from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { useFeedback } from '../components/FeedbackProvider';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api, type AiSettingsAdmin, type SearchEngineProvider } from '../lib/api';

export function AiSettingsAdminPage() {
  const { user } = useAuth();
  const { toast, confirm } = useFeedback();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testingSearch, setTestingSearch] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [apiKeyMasked, setApiKeyMasked] = useState('');
  const [model, setModel] = useState('');
  const [bowCost, setBowCost] = useState('1');

  const [searchProvider, setSearchProvider] = useState<SearchEngineProvider>('');
  const [searchApiKeyInput, setSearchApiKeyInput] = useState('');
  const [hasSearchApiKey, setHasSearchApiKey] = useState(false);
  const [searchApiKeyMasked, setSearchApiKeyMasked] = useState('');
  const [publicBaseUrl, setPublicBaseUrl] = useState('');

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const applySettings = (s: AiSettingsAdmin) => {
    setEnabled(s.enabled);
    setApiBaseUrl(s.api_base_url);
    setHasApiKey(s.has_api_key);
    setApiKeyMasked(s.api_key_masked);
    setModel(s.model);
    setBowCost(String(s.bow_cost));
    setSearchProvider(s.search_provider || '');
    setHasSearchApiKey(s.has_search_api_key);
    setSearchApiKeyMasked(s.search_api_key_masked);
    setPublicBaseUrl(s.public_base_url || '');
  };

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminGetAiSettings();
      applySettings(res.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 AI 配置失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      loadSettings();
    }
  }, [user?.role, loadSettings]);

  if (!user) return null;
  if (user.role !== 'admin') {
    return <Navigate to="/me" replace />;
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const parsedCost = Number(bowCost);
      const safeCost = Number.isFinite(parsedCost) ? Math.max(0, Math.min(100, Math.round(parsedCost))) : 1;
      const res = await api.adminUpdateAiSettings({
        enabled,
        api_base_url: apiBaseUrl.trim(),
        api_key: apiKeyInput.trim() || undefined,
        model: model.trim(),
        bow_cost: safeCost,
        search_provider: searchProvider,
        search_api_key: searchApiKeyInput.trim() || undefined,
        public_base_url: publicBaseUrl.trim(),
      });
      applySettings(res.settings);
      setApiKeyInput('');
      setSearchApiKeyInput('');
      setNotice('AI 接口配置已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存配置失败');
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    const ok = await confirm({
      title: '清除 API Key？',
      message: '清除后需要重新填写才能使用 AI 识别。',
      confirmText: '确认清除',
      danger: true,
    });
    if (!ok) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await api.adminUpdateAiSettings({ clear_api_key: true });
      applySettings(res.settings);
      setApiKeyInput('');
      toast('已清除 API Key', 'default');
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setNotice('');
    setError('');
    try {
      const res = await api.adminTestAiSettings({
        api_base_url: apiBaseUrl.trim() || undefined,
        api_key: apiKeyInput.trim() || undefined,
        model: model.trim() || undefined,
      });
      setNotice(`连接成功（${res.latencyMs ?? 0}ms）`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '连接测试失败');
    } finally {
      setTesting(false);
    }
  };

  const handleClearSearchKey = async () => {
    const ok = await confirm({
      title: '清除搜图 API Key？',
      message: '清除后将退回内置官网与图鉴比对。',
      confirmText: '确认清除',
      danger: true,
    });
    if (!ok) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await api.adminUpdateAiSettings({ clear_search_api_key: true });
      applySettings(res.settings);
      setSearchApiKeyInput('');
      toast('已清除搜图 API Key', 'default');
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSaving(false);
    }
  };

  const handleTestSearch = async () => {
    setTestingSearch(true);
    setNotice('');
    setError('');
    try {
      const res = await api.adminTestSearchSettings({
        search_provider: searchProvider,
        search_api_key: searchApiKeyInput.trim() || undefined,
      });
      setNotice(`搜图引擎连通成功（${res.latencyMs ?? 0}ms，返回 ${res.resultCount ?? 0} 条）`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '搜图引擎测试失败');
    } finally {
      setTestingSearch(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-2xl mx-auto space-y-5">
        <Link
          to="/me"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          返回我的
        </Link>

        <div className="flex items-center gap-2.5">
          <Sparkles className="w-6 h-6 text-[var(--accent)]" />
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
            AI 接口设置
          </h1>
        </div>

        {notice && (
          <div className="px-4 py-3 rounded-2xl bg-[#EEF8F2] border border-[#BEE2CD] text-sm text-[#397354] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="px-4 py-3 rounded-2xl bg-[#FFF0F3] border border-[#F3B6C6] text-sm text-[#B83B5E]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="lace-card h-72 animate-pulse bg-[var(--surface-soft)]" />
        ) : (
          <form onSubmit={handleSave} className="dollhouse-card p-5 sm:p-6 space-y-4">
            <CornerFlourishes />

            <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] cursor-pointer">
              <span className="font-semibold text-sm">启用 AI 识别</span>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-5 h-5 accent-[var(--accent)] rounded cursor-pointer"
              />
            </label>

            <div>
              <label className="block text-sm font-semibold mb-1">API Base URL（OpenAI 兼容）</label>
              <input
                type="url"
                value={apiBaseUrl}
                onChange={(e) => setApiBaseUrl(e.target.value)}
                placeholder="https://api.openai.com/v1"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-sm font-semibold flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
                  API Key
                </label>
                {hasApiKey && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] font-mono">
                      已配置 {apiKeyMasked}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearKey}
                      disabled={saving}
                      className="inline-flex items-center gap-0.5 text-xs text-[#B83B5E] hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      清除
                    </button>
                  </div>
                )}
              </div>
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={hasApiKey ? '留空保持当前 Key 不变' : 'sk-...'}
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-sm font-semibold mb-1">模型名称（支持识图）</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="gpt-4o-mini / qwen-vl-max"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">单次消耗蝴蝶结</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={bowCost}
                  onChange={(e) => setBowCost(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
                <p className="text-xs text-[var(--ink-muted)] mt-1">设为 0 即免费；管理员免扣</p>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-lace)] space-y-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                <Globe className="w-4 h-4 text-[var(--accent)]" />
                <span>全网以图搜图引擎（选填 · 覆盖淘宝国牌/闲鱼/新款）</span>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">搜图引擎</label>
                <select
                  value={searchProvider}
                  onChange={(e) => setSearchProvider(e.target.value as SearchEngineProvider)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="">不启用（仅使用内置官网 + 图鉴比对）</option>
                  <option value="serper">Serper（Google Lens + 搜图）</option>
                  <option value="serpapi">SerpApi（Google Lens + 搜图）</option>
                  <option value="searchapi">SearchApi（Google Lens + 搜图）</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-sm font-semibold flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
                    搜图 API Key
                  </label>
                  {hasSearchApiKey && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] font-mono">
                        已配置 {searchApiKeyMasked}
                      </span>
                      <button
                        type="button"
                        onClick={handleClearSearchKey}
                        disabled={saving}
                        className="inline-flex items-center gap-0.5 text-xs text-[#B83B5E] hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        清除
                      </button>
                    </div>
                  )}
                </div>
                <input
                  type="password"
                  value={searchApiKeyInput}
                  onChange={(e) => setSearchApiKeyInput(e.target.value)}
                  placeholder={hasSearchApiKey ? '留空保持当前 Key 不变' : '选填，填写对应平台 API Key'}
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">公网访问基址（选填，供以图搜图读取图片）</label>
                <input
                  type="url"
                  value={publicBaseUrl}
                  onChange={(e) => setPublicBaseUrl(e.target.value)}
                  placeholder="https://ovochat.xyz/lovelo"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleTestSearch}
                disabled={testingSearch || saving || !searchProvider}
                className="btn-soft inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                <Globe className="w-4 h-4 text-[var(--accent)]" />
                {testingSearch ? '测试搜图中...' : '测试搜图引擎'}
              </button>
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || saving}
                className="btn-soft inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                <Wifi className="w-4 h-4 text-[var(--accent)]" />
                {testing ? '测试中...' : '测试连接'}
              </button>
              <button
                type="submit"
                disabled={saving || testing || testingSearch}
                className="btn-primary px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? '保存中...' : '保存配置'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Layout>
  );
}
