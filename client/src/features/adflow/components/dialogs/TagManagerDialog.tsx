/**
 * TagManagerDialog
 * 职责：标签管理——全量搜索 + 所有标签按 code 统一容器分组 CRUD（系统标签不可删）
 * 场景：顶栏 "标签" 按钮 / 标签池 "+" 按钮
 * 可替换性：归属组 / icon / 颜色均复用 shared 机制控件，本弹窗仅注入业务策略
 */
import { useMemo, useState } from 'react';
import { Plus, Search, Settings, Trash2 } from 'lucide-react';
import { useAdFlow } from '../../AdFlowProvider';
import { useToast } from '@/shared/components/Toast';
import {
  ADFLOW_DEFAULT_PROJECT_TYPE,
  ADFLOW_UNGROUPED_CODE,
  buildPhaseConfig,
  codeLabel,
  orderGroupKeys,
} from '../../constants';
import { AddTagDialog } from './AddTagDialog';
import { EditTagDialog } from './EditTagDialog';
import type { AdFlowPhase, AdFlowTag } from '@/shared/types/adflow';

interface TagManagerDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

function matchTag(tag: AdFlowTag, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (tag.name.toLowerCase().includes(q)) return true;
  if (tag.code && tag.code.toLowerCase().includes(q)) return true;
  return false;
}

export function TagManagerDialog({ isOpen, onClose }: TagManagerDialogProps) {
  const { tags, removeTag, renameGroup, currentProject } = useAdFlow();
  const [search, setSearch] = useState('');
  const [addCode, setAddCode] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editTag, setEditTag] = useState<AdFlowTag | null>(null);
  // 正在改名的自定义组 code + 输入草稿（null 表示无组处于改名态）
  const [renamingCode, setRenamingCode] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const toast = useToast();

  const projectType = currentProject?.projectType ?? ADFLOW_DEFAULT_PROJECT_TYPE;

  // 未分组容器不可改名，其余全部允许
  const isRenameable = (key: string) => key !== ADFLOW_UNGROUPED_CODE;
  const colorTheme = currentProject?.colorTheme ?? 'gray';

  const phaseConfig = useMemo(
    () => buildPhaseConfig(colorTheme, projectType),
    [colorTheme, projectType],
  );

  // 所有标签（系统 + 自定义）按 code 统一分组（应用搜索过滤）
  const groupedByCode = useMemo(() => {
    const map = new Map<string, AdFlowTag[]>();
    tags
      .filter((t) => matchTag(t, search))
      .forEach((t) => {
        const key = t.code || ADFLOW_UNGROUPED_CODE;
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(t);
      });
    return map;
  }, [tags, search]);

  const orderedKeys = useMemo(
    () => orderGroupKeys(Array.from(groupedByCode.keys())),
    [groupedByCode],
  );

  const total = useMemo(
    () =>
      Array.from(groupedByCode.values()).reduce(
        (sum: number, arr: AdFlowTag[]) => sum + arr.length,
        0,
      ),
    [groupedByCode],
  );

  if (!isOpen) return null;

  // 组头「+」传入组 code；未分组传 null（不预填归属组）
  const openAdd = (code: string | null) => {
    let target = code;
    if (code === ADFLOW_UNGROUPED_CODE) target = null;
    setAddCode(target);
    setAddOpen(true);
  };

  const handleDelete = async (id: string, name: string) => {
    const ok = window.confirm(`确定要删除标签「${name}」吗？`);
    if (!ok) return;
    try {
      await removeTag(id);
      toast.success('已删除');
    } catch (err) {
      console.error('[AdFlow] 删除标签失败', err);
      toast.error('删除失败');
    }
  };

  // 双击自定义组头进入改名态
  const startRename = (code: string) => {
    setRenamingCode(code);
    setRenameDraft(code);
  };

  const cancelRename = () => {
    setRenamingCode(null);
    setRenameDraft('');
  };

  // 提交改名：草稿为空或未变则静默退出，否则批量改 code
  const commitRename = async (oldCode: string) => {
    const next = renameDraft.trim();
    if (!next || next === oldCode) {
      cancelRename();
      return;
    }
    try {
      await renameGroup(oldCode, next);
      toast.success('已重命名');
    } catch (err) {
      console.error('[AdFlow] 分组重命名失败', err);
      toast.error('重命名失败');
    } finally {
      cancelRename();
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-800">标签管理</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* 全量搜索（匹配 name / code）+ 右侧添加标签 */}
        <div className="px-5 pt-4 flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-lg">
            <Search size={15} className="text-slate-400 shrink-0" />
            <input
              type="text"
              placeholder="搜索标签名 / 组 code"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
            />
          </div>
          <button
            type="button"
            onClick={() => openAdd(null)}
            className="shrink-0 flex items-center gap-1 px-3 py-2 bg-slate-700 text-white rounded-lg text-sm hover:bg-slate-800"
          >
            <Plus size={14} />
            添加标签
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="text-xs font-semibold text-slate-500 uppercase mb-2">
            全部标签 ({total})
          </div>

          {/* 统一 code 容器：系统 code 翻中文，自定义 code 原文；系统标签不可删 */}
          <div className="space-y-3">
            {orderedKeys.length === 0 ? (
              <div className="text-xs text-slate-400 text-center py-3">暂无标签</div>
            ) : null}
            {orderedKeys.map((key) => {
              const groupTags = groupedByCode.get(key) ?? [];
              if (groupTags.length === 0) return null;
              // 系统 code(=phase) 取环节色；自定义 / 未分组回退 custom 色板 → 同样随项目主题色走
              const cfg = phaseConfig[key as AdFlowPhase] ?? phaseConfig.custom;
              const groupColor = cfg.color;
              const groupBg = cfg.lightColor;
              const groupTextColor = cfg.darkColor;
              return (
                <div key={key}>
                  <div
                    className="flex items-center gap-2 px-2 py-1 rounded mb-1"
                    style={{ background: groupBg }}
                  >
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ background: groupColor }}
                    />
                    {renamingCode === key ? (
                      <input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => commitRename(key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename(key);
                          if (e.key === 'Escape') cancelRename();
                        }}
                        className="text-xs font-semibold bg-white/80 border border-slate-300 rounded px-1 py-0.5 outline-none focus:ring-1 focus:ring-slate-400 min-w-0 w-28"
                        style={{ color: groupTextColor }}
                      />
                    ) : (
                      <span
                        className="text-xs font-semibold"
                        style={{ color: groupTextColor }}
                        title={isRenameable(key) ? '双击重命名分组' : undefined}
                        onDoubleClick={
                          isRenameable(key) ? () => startRename(key) : undefined
                        }
                      >
                        {codeLabel(key, projectType)}
                      </span>
                    )}
                    <span className="ml-auto text-[10px] text-slate-400">{groupTags.length}</span>
                    <button
                      type="button"
                      title="向该组添加标签"
                      onClick={() => openAdd(key)}
                      className="p-0.5 text-slate-400 hover:text-slate-700"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  <div className="space-y-0.5">
                    {groupTags.map((tag) => {
                      const tagColor =
                        tag.color ||
                        phaseConfig[(tag.phase ?? 'custom') as AdFlowPhase]?.color ||
                        groupColor;
                      return (
                        <div
                          key={tag.id}
                          className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-slate-50 text-xs"
                          style={{ borderLeft: `2px solid ${tagColor}` }}
                        >
                          <span className="text-sm">{tag.icon || '🏷️'}</span>
                          <span className="truncate text-slate-700">{tag.name}</span>
                          <div className="ml-auto flex items-center gap-1">
                            <button
                              type="button"
                              title="编辑标签"
                              onClick={() => setEditTag(tag)}
                              className="p-0.5 text-slate-400 hover:text-slate-700"
                            >
                              <Settings size={13} />
                            </button>
                            <button
                              type="button"
                              title="删除标签"
                              onClick={() => handleDelete(tag.id, tag.name)}
                              className="p-0.5 text-slate-400 hover:text-red-500"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-5 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-700 text-white rounded-lg text-sm hover:bg-slate-800"
          >
            关闭
          </button>
        </div>
      </div>

      {/* 添加标签：独立浮动弹窗，浮于本弹窗之上；条件渲染保证每次打开都是全新表单 */}
      {addOpen ? (
        <AddTagDialog isOpen onClose={() => setAddOpen(false)} defaultCode={addCode} />
      ) : null}

      {/* 编辑标签：条件渲染保证每次打开都读最新 tag 数据 */}
      {editTag ? (
        <EditTagDialog isOpen tag={editTag} onClose={() => setEditTag(null)} />
      ) : null}
    </div>
  );
}
