import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Edit2, Trash2, Zap, RefreshCw, X, Eye, EyeOff, Star } from 'lucide-react';
import api from '@/shared/api/client';
import type { AIProviderConfig, SystemAiProviderPref } from '@/shared/types';
import { CodeSearchSelect } from '@/shared/components/CodeSearchSelect';
import { useSystemPreference } from '@/shared/hooks/useSystemPreference';
import { SYSTEM_PREF_KEYS, AI_DEFAULT_PROVIDER_DEFAULT } from '@/shared/constants/system';

type ProviderFormState = {
  name: string;
  code: string;
  note: string;
  tags: string[];
  protocol: string;
  api_base: string;
  api_key: string;
  default_model: string;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
};

const PROTOCOL_OPTIONS = [
  'OpenAI',
  'OpenAI-Compatible',
  'Anthropic',
  'Anthropic Messages (Native)',
  'Amazon-Bedrock',
  'Google'
];

const TAG_OPTIONS = ['llm', 'vision', 'multimodal', 'tts', 'image-gen', 'reasoning', 'embeddings', 'realtime-voice', 'web-search', 'tool-calling'];

const TAG_LABELS: Record<string, string> = {
  llm: '语言模型',
  vision: '视觉',
  multimodal: '多模态',
  tts: '文本转语音',
  'image-gen': '图像生成',
  reasoning: '推理',
  embeddings: '嵌入',
  'realtime-voice': '实时语音',
  'web-search': '联网搜索',
  'tool-calling': '工具调用',
};

const EMPTY_FORM: ProviderFormState = {
  name: '',
  code: '',
  note: '',
  tags: ['llm'],
  protocol: 'OpenAI',
  api_base: '',
  api_key: '',
  default_model: '',
  is_default: false,
  is_active: true,
  sort_order: 0,
};

export function AIProviderManager() {
  const [items, setItems] = useState<AIProviderConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [tagFilter, setTagFilter] = useState('');
  const [message, setMessage] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [editing, setEditing] = useState<AIProviderConfig | null>(null);
  const [form, setForm] = useState<ProviderFormState>(EMPTY_FORM);
  const [showApiKey, setShowApiKey] = useState(false);

  // AI 全局默认 provider（system_preferences 全局单例；Agent/对话类功能统一读取）
  const [aiDefaultPref, setAiDefaultPref] = useSystemPreference<SystemAiProviderPref>(
    SYSTEM_PREF_KEYS.AI_DEFAULT_PROVIDER,
    AI_DEFAULT_PROVIDER_DEFAULT,
  );

  // 全局默认下拉候选：当前列表中启用的配置（注意 items 随上方 tag 筛选变化）
  const activeProviders = useMemo(() => items.filter((item) => item.isActive), [items]);

  const handleAiDefaultChange = (name: string) => {
    if (name === '') {
      setAiDefaultPref({ provider: null });
    } else {
      setAiDefaultPref({ provider: name });
    }
  };

  const filteredItems = useMemo(() => {
    if (!tagFilter) return items;
    return items.filter((item) => (item.tag || []).includes(tagFilter));
  }, [items, tagFilter]);

  const groupedItems = useMemo(() => {
    const groups: Record<string, AIProviderConfig[]> = {};
    const noCode: AIProviderConfig[] = [];
    
    filteredItems.forEach((item) => {
      const code = item.code || '';
      if (!code) {
        noCode.push(item);
      } else {
        if (!groups[code]) {
          groups[code] = [];
        }
        groups[code].push(item);
      }
    });
    
    // 有 code 的放前面，无 code 的放后面
    return {
      grouped: groups,
      noCode,
    };
  }, [filteredItems]);

  const existingCodes = useMemo(() => {
    const codes = new Set<string>();
    items.forEach((item) => {
      if (item.code) {
        codes.add(item.code);
      }
    });
    return Array.from(codes).sort();
  }, [items]);

  const loadItems = async () => {
    setLoading(true);
    setMessage('');
    try {
      const data = await api.ai.providers.config.getAll(
        tagFilter ? { tag: tagFilter } : undefined
      );
      setItems(data);
    } catch (error) {
      console.error(error);
      setMessage('加载模型配置失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadItems();
  }, [tagFilter]);

  const closeModal = () => {
    setIsOpen(false);
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowApiKey(false);
  };

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowApiKey(false);
    setIsOpen(true);
  };

  const openEdit = (item: AIProviderConfig) => {
    setEditing(item);
    setForm({
      name: item.name,
      code: item.code || '',
      note: item.note || '',
      tags: item.tag && item.tag.length > 0 ? item.tag : ['llm'],
      protocol: item.protocol,
      api_base: item.apiBase || '',
      api_key: item.hasApiKey ? (item.apiKeyMasked || '••••••••') : '',
      default_model: item.defaultModel,
      is_default: item.isDefault,
      is_active: item.isActive,
      sort_order: item.sortOrder,
    });
    setShowApiKey(false);
    setIsOpen(true);
  };

  const save = async () => {
    if (!form.name.trim() || !form.protocol.trim() || !form.default_model.trim()) {
      setMessage('请填写 name / protocol / default_model');
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim() || undefined,
        note: form.note.trim() || undefined,
        tag: form.tags.length > 0 ? form.tags : undefined,
        protocol: form.protocol.trim(),
        api_base: form.api_base.trim() || undefined,
        api_key: form.api_key.trim() || undefined,
        default_model: form.default_model.trim(),
        is_default: form.is_default,
        is_active: form.is_active,
        sort_order: form.sort_order || 0,
      };
      if (editing) {
        await api.ai.providers.config.update(editing.id, payload);
      } else {
        await api.ai.providers.config.create(payload);
      }
      closeModal();
      await loadItems();
    } catch (error) {
      console.error(error);
      setMessage('保存失败，请检查参数或网络');
    } finally {
      setLoading(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('确认删除该模型配置？')) return;
    setLoading(true);
    setMessage('');
    try {
      await api.ai.providers.config.delete(id);
      await loadItems();
    } catch (error) {
      console.error(error);
      setMessage('删除失败');
    } finally {
      setLoading(false);
    }
  };

  const testProvider = async (id: string, tag?: string) => {
    setLoading(true);
    setMessage('');
    try {
      const res = await api.ai.providers.config.test(id, { test_tag: tag || 'llm' });
      setMessage(res.message);
    } catch (error) {
      console.error(error);
      setMessage('测试失败，请检查 API Key / Endpoint / 模型');
    } finally {
      setLoading(false);
    }
  };

  const toggleTag = (tag: string) => {
    setForm((prev) => {
      const exists = prev.tags.includes(tag);
      return {
        ...prev,
        tags: exists ? prev.tags.filter((t) => t !== tag) : [...prev.tags, tag],
      };
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xl font-bold text-text-base flex items-center gap-2">
            <Zap size={20} className="text-blue-500" />
            大模型配置
          </h3>
          <p className="text-sm text-text-muted mt-1">
            通用模型配置库，支持 llm / multimodal / tts / image-gen 等场景复用
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="bg-surface-base border-none rounded-xl px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/5 dark:text-white transition-all"
          >
            <option value="">全部标签</option>
            {TAG_OPTIONS.map((tag) => (
              <option key={tag} value={tag}>{TAG_LABELS[tag] || tag}</option>
            ))}
          </select>
          <button
            onClick={() => void loadItems()}
            className="p-2.5 rounded-xl border border-surface-border text-gray-500 hover:text-text-base transition-all bg-surface-elevated shadow-sm"
            title="刷新数据"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin text-blue-500' : ''} />
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-primary-dark text-text-inverse shadow-lg shadow-black/10 dark:shadow-white/5 transition-all active:scale-95 hover:brightness-110"
          >
            <Plus size={18} />
            添加 Provider
          </button>
        </div>
      </div>

      {/* 全局默认模型（system_preferences 单例，Agent/对话类功能统一读取） */}
      <div className="flex items-center gap-4 px-5 py-4 bg-surface-elevated border border-surface-border rounded-2xl shadow-sm">
        <Star size={18} className="text-amber-500 shrink-0" />
        <div className="flex-1 min-w-0">
          <span className="text-sm font-bold text-text-base">全局默认模型</span>
          <p className="text-xs text-text-muted mt-0.5">
            排期助手等 Agent 功能统一使用；「跟随默认标记」= 使用下方表格中勾了「默认」的 Provider
          </p>
        </div>
        <select
          value={aiDefaultPref.provider ?? ''}
          onChange={(e) => handleAiDefaultChange(e.target.value)}
          className="bg-surface-base border-none rounded-xl px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/5 dark:text-white transition-all max-w-[280px]"
        >
          <option value="">跟随默认标记</option>
          {activeProviders.map((item) => (
            <option key={item.id} value={item.name}>
              {item.name}（{item.defaultModel}）
            </option>
          ))}
        </select>
      </div>

      {message && (
        <div className="px-4 py-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-xl text-sm text-blue-700 dark:text-blue-300 flex items-center gap-2">
          <Zap size={14} />
          {message}
        </div>
      )}

      <div className="bg-surface-elevated border border-surface-border rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {Object.keys(groupedItems.grouped).length === 0 && groupedItems.noCode.length === 0 ? (
            <div className="px-6 py-12 text-center text-text-muted italic">暂无模型配置</div>
          ) : (
            <div className="divide-y divide-surface-border">
              {/* 有归类的分组 */}
              {Object.entries(groupedItems.grouped).map(([code, providers]) => (
                <div key={code}>
                  <div className="px-6 py-3 bg-surface-base/50 flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                    <span className="font-bold text-text-base">{code}</span>
                    <span className="text-xs text-text-muted">({providers.length} 个模型)</span>
                  </div>
                  <table className="w-full text-sm border-collapse">
                    <tbody className="divide-y divide-surface-border">
                      {providers.map((item) => (
                        <tr key={item.id} className="hover:bg-surface-base/50 transition-colors">
                          <td className="px-6 py-4 text-text-secondary w-48">{item.name}</td>
                          <td className="px-6 py-4">
                            <div className="flex flex-wrap gap-1.5">
                              {(item.tag && item.tag.length > 0 ? item.tag : ['llm']).map((tagItem) => (
                                <span
                                  key={tagItem}
                                  className="px-2.5 py-1 rounded-lg bg-neutral-light text-text-secondary text-[11px] font-bold uppercase"
                                >
                                  {TAG_LABELS[tagItem] || tagItem}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-[11px] font-bold uppercase">
                              {item.protocol}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-xs text-text-muted max-w-[200px] truncate">{item.apiBase || '-'}</td>
                          <td className="px-6 py-4 font-mono text-xs dark:text-text-muted">{item.defaultModel}</td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase ${
                                item.isActive 
                                  ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' 
                                  : 'bg-neutral-light text-text-muted'
                              }`}>
                                {item.isActive ? '启用' : '停用'}
                              </span>
                              {item.isDefault && (
                                <span className="px-2.5 py-1 rounded-lg bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 text-[11px] font-bold uppercase">
                                  默认
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button 
                                onClick={() => void testProvider(item.id, item.tag?.[0])}
                                className="p-1.5 rounded-lg text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors" 
                                title="测试连通性"
                              >
                                <Zap size={16} />
                              </button>
                              <button 
                                onClick={() => openEdit(item)} 
                                className="p-1.5 rounded-lg text-text-muted hover:text-text-base hover:bg-surface-base transition-colors" 
                                title="编辑"
                              >
                                <Edit2 size={16} />
                              </button>
                              <button 
                                onClick={() => void remove(item.id)} 
                                className="p-1.5 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors" 
                                title="删除"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
              {/* 无归类的 */}
              {groupedItems.noCode.length > 0 && (
                <div key="no-code">
                  <div className="px-6 py-3 bg-surface-base/50 flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-gray-400 shrink-0" />
                    <span className="font-bold text-text-base">未归类</span>
                    <span className="text-xs text-text-muted">({groupedItems.noCode.length} 个模型)</span>
                  </div>
                  <table className="w-full text-sm border-collapse">
                    <tbody className="divide-y divide-surface-border">
                      {groupedItems.noCode.map((item) => (
                        <tr key={item.id} className="hover:bg-surface-base/50 transition-colors">
                          <td className="px-6 py-4 text-text-secondary w-48">{item.name}</td>
                          <td className="px-6 py-4">
                            <div className="flex flex-wrap gap-1.5">
                              {(item.tag && item.tag.length > 0 ? item.tag : ['llm']).map((tagItem) => (
                                <span
                                  key={tagItem}
                                  className="px-2.5 py-1 rounded-lg bg-neutral-light text-text-secondary text-[11px] font-bold uppercase"
                                >
                                  {TAG_LABELS[tagItem] || tagItem}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-[11px] font-bold uppercase">
                              {item.protocol}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-xs text-text-muted max-w-[200px] truncate">{item.apiBase || '-'}</td>
                          <td className="px-6 py-4 font-mono text-xs dark:text-text-muted">{item.defaultModel}</td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase ${
                                item.isActive 
                                  ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' 
                                  : 'bg-neutral-light text-text-muted'
                              }`}>
                                {item.isActive ? '启用' : '停用'}
                              </span>
                              {item.isDefault && (
                                <span className="px-2.5 py-1 rounded-lg bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 text-[11px] font-bold uppercase">
                                  默认
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button 
                                onClick={() => void testProvider(item.id, item.tag?.[0])}
                                className="p-1.5 rounded-lg text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors" 
                                title="测试连通性"
                              >
                                <Zap size={16} />
                              </button>
                              <button 
                                onClick={() => openEdit(item)} 
                                className="p-1.5 rounded-lg text-text-muted hover:text-text-base hover:bg-surface-base transition-colors" 
                                title="编辑"
                              >
                                <Edit2 size={16} />
                              </button>
                              <button 
                                onClick={() => void remove(item.id)} 
                                className="p-1.5 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors" 
                                title="删除"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-surface-overlay rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in duration-200 flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-surface-border flex justify-between items-center bg-surface-base/50">
              <h4 className="font-bold text-text-base flex items-center gap-2">
                {editing ? <Edit2 size={18} /> : <Plus size={18} />}
                {editing ? '编辑 Provider' : '新增 Provider'}
              </h4>
              <button
                onClick={closeModal}
                className="text-text-muted hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-6 overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-text-muted uppercase tracking-wider">Provider Name *</label>
                  <input 
                    className="w-full bg-gray-50 dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white transition-all" 
                    placeholder="例如: minimax" 
                    value={form.name} 
                    onChange={(e) => setForm({ ...form, name: e.target.value })} 
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-text-muted uppercase tracking-wider">归类代码</label>
                  <CodeSearchSelect
                    existingCodes={existingCodes}
                    value={form.code}
                    onChange={(code) => setForm({ ...form, code })}
                    placeholder="选择或输入归类代码..."
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-text-muted uppercase tracking-wider">备注</label>
                  <input 
                    className="w-full bg-gray-50 dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white transition-all" 
                    placeholder="例如: 仅文本推理，生产环境主线路由" 
                    value={form.note} 
                    onChange={(e) => setForm({ ...form, note: e.target.value })} 
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-text-muted uppercase tracking-wider">服务标签（可多选）</label>
                  <div className="grid grid-cols-2 gap-2 bg-gray-50 dark:bg-gray-900 rounded-xl p-3">
                    {TAG_OPTIONS.map((tag) => (
                      <label key={tag} className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.tags.includes(tag)}
                          onChange={() => toggleTag(tag)}
                          className="w-4 h-4 rounded border-gray-300"
                        />
                        <span>{TAG_LABELS[tag] || tag}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-text-muted uppercase tracking-wider">接入协议</label>
                  <select 
                    className="w-full bg-gray-50 dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white transition-all cursor-pointer" 
                    value={form.protocol} 
                    onChange={(e) => setForm({ ...form, protocol: e.target.value })}
                  >
                    {PROTOCOL_OPTIONS.map((protocol) => <option key={protocol} value={protocol}>{protocol}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-text-muted uppercase tracking-wider">默认模型 *</label>
                  <input 
                    className="w-full bg-gray-50 dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white transition-all font-mono" 
                    placeholder="例如: abab6.5-chat" 
                    value={form.default_model} 
                    onChange={(e) => setForm({ ...form, default_model: e.target.value })} 
                  />
                </div>
                <div className="col-span-2 space-y-1.5">
                  <label className="block text-xs font-bold text-text-muted uppercase tracking-wider">API Endpoint</label>
                  <input 
                    className="w-full bg-gray-50 dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white transition-all" 
                    placeholder="例如: https://api.minimax.chat/v1" 
                    value={form.api_base} 
                    onChange={(e) => setForm({ ...form, api_base: e.target.value })} 
                  />
                </div>
                <div className="col-span-2 space-y-1.5">
                  <label className="block text-xs font-bold text-text-muted uppercase tracking-wider">API Key</label>
                  <div className="relative">
                    <input 
                      className="w-full bg-gray-50 dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 pr-10 text-sm font-medium outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white transition-all" 
                      placeholder={editing ? '留空则保持原值' : '输入您的 API Key'} 
                      type={showApiKey ? 'text' : 'password'} 
                      value={form.api_key} 
                      onChange={(e) => setForm({ ...form, api_key: e.target.value })} 
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                    >
                      {showApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-text-muted uppercase tracking-wider">故障执行顺序优先级</label>
                  <input 
                    className="w-full bg-gray-50 dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white transition-all" 
                    type="number" 
                    placeholder="0" 
                    value={form.sort_order} 
                    onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value || 0) })} 
                  />
                </div>
                <div className="flex items-center gap-6 pt-6">
                  <label className="flex items-center gap-2 cursor-pointer group">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 transition-all cursor-pointer" 
                      checked={form.is_default} 
                      onChange={(e) => setForm({ ...form, is_default: e.target.checked })} 
                    /> 
                    <span className="text-sm font-bold text-text-secondary group-hover:text-blue-500 transition-colors">默认 Provider</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer group">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 transition-all cursor-pointer" 
                      checked={form.is_active} 
                      onChange={(e) => setForm({ ...form, is_active: e.target.checked })} 
                    /> 
                    <span className="text-sm font-bold text-text-secondary group-hover:text-emerald-500 transition-colors">激活状态</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-surface-base/50 border-t border-surface-border flex justify-end gap-3">
              <button 
                onClick={closeModal} 
                className="px-6 py-2.5 rounded-xl border border-surface-border text-sm font-bold text-gray-600 dark:text-text-muted hover:bg-surface-base transition-all active:scale-95"
              >
                取消
              </button>
              <button 
                onClick={() => void save()} 
                disabled={loading}
                className="px-8 py-2.5 rounded-xl bg-primary-dark text-text-inverse text-sm font-bold shadow-lg shadow-black/10 dark:shadow-white/5 transition-all active:scale-95 hover:brightness-110 disabled:opacity-50"
              >
                {loading ? '正在保存...' : '保存配置'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
