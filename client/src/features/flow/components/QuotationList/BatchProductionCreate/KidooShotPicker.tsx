/**
 * 从 Kidoo 拉取镜头（两步选择器）
 *
 * 职责: 手动选 Kidoo 项目 → 多选该项目镜头 → 回吐镜头名（= 制作 code）给批量创建
 * 复用: 两步均复用 MultiSelectDialog（选项目=单选、选镜头=多选树形），不再造选择 UI
 * 边界: 纯读 Kidoo，不落库；镜头名交由父级并入 codeText，下游沿用既有 code 展开链路
 * 映射: 不做 FORGE↔Kidoo 项目自动匹配，项目由用户手动选（本期决策）
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import type { KidooProject, KidooShot } from '@/shared/types';
import api from '@/shared/api/client';
import { useToast } from '@/shared/components/Toast';
import { MultiSelectDialog, type MultiSelectItem } from '@/shared/components/MultiSelectDialog';

// 序列分组节点 id 前缀：与真实 shot id 隔离，避免误当镜头选中
const SEQ_GROUP_PREFIX = 'seq:';
// 无序列归属的镜头统一挂到此分组
const UNGROUPED_NAME = '未分类';

type Phase = 'project' | 'shot';

interface KidooShotPickerProps {
  isOpen: boolean;
  onClose: () => void;
  /** 确认后回吐选中的镜头名（父级并入 codeText 去重） */
  onPick: (shotNames: string[]) => void;
}

/** 镜头帧范围徽标文案（缺省返回镜头类型或空） */
function shotBadge(shot: KidooShot): string | undefined {
  if (shot.frame_start != null && shot.frame_end != null) {
    return `${shot.frame_start}-${shot.frame_end}`;
  }
  return shot.shot_type ?? undefined;
}

/** 镜头列表 → MultiSelectDialog 树形项（序列分组 + 镜头叶子） */
function buildShotItems(shots: KidooShot[]): MultiSelectItem[] {
  const items: MultiSelectItem[] = [];
  const seenGroups = new Set<string>();

  for (const shot of shots) {
    const seqName = shot.sequence_name ?? UNGROUPED_NAME;
    const groupId = `${SEQ_GROUP_PREFIX}${seqName}`;
    if (!seenGroups.has(groupId)) {
      seenGroups.add(groupId);
      items.push({ id: groupId, name: seqName, isGroup: true });
    }
    items.push({
      id: shot.id,
      name: shot.name,
      code: shotBadge(shot),
      parentId: groupId,
    });
  }
  return items;
}

export const KidooShotPicker: React.FC<KidooShotPickerProps> = ({ isOpen, onClose, onPick }) => {
  const toast = useToast();

  const [phase, setPhase] = useState<Phase>('project');
  const [projects, setProjects] = useState<KidooProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);

  const [shots, setShots] = useState<KidooShot[]>([]);
  const [shotsLoading, setShotsLoading] = useState(false);
  const [selectedShotIds, setSelectedShotIds] = useState<string[]>([]);

  // 打开时拉项目并复位到第一步
  useEffect(() => {
    if (!isOpen) return;
    setPhase('project');
    setSelectedProjectIds([]);
    setSelectedShotIds([]);
    setShots([]);
    setProjectsLoading(true);
    api.kidoo
      .getProjects()
      .then((list) => setProjects(list))
      .catch(() => toast.error('Kidoo 项目加载失败'))
      .finally(() => setProjectsLoading(false));
  }, [isOpen, toast]);

  const projectItems = useMemo<MultiSelectItem[]>(
    () => projects.map((p) => ({ id: p.id, name: p.name, code: p.code })),
    [projects]
  );

  const shotItems = useMemo(() => buildShotItems(shots), [shots]);

  // 第一步确认：拉该项目镜头并进入第二步
  const handleConfirmProject = useCallback(() => {
    const projectId = selectedProjectIds[0];
    if (!projectId) return;
    setShotsLoading(true);
    setSelectedShotIds([]);
    setPhase('shot');
    api.kidoo
      .getShots(projectId)
      .then((list) => setShots(list))
      .catch(() => toast.error('Kidoo 镜头加载失败'))
      .finally(() => setShotsLoading(false));
  }, [selectedProjectIds, toast]);

  // 第二步确认：镜头 id → 镜头名，回吐父级
  const handleConfirmShots = useCallback(() => {
    const chosen = new Set(selectedShotIds);
    const names = shots.filter((s) => chosen.has(s.id)).map((s) => s.name);
    onPick(names);
  }, [selectedShotIds, shots, onPick]);

  if (!isOpen) return null;

  if (phase === 'project') {
    return (
      <MultiSelectDialog
        isOpen
        singleSelect
        title="选择 Kidoo 项目"
        items={projectItems}
        selectedIds={selectedProjectIds}
        onChange={setSelectedProjectIds}
        onConfirm={handleConfirmProject}
        onClose={onClose}
        searchPlaceholder="搜索项目 / 编码"
        emptyText={projectsLoading ? '加载中…' : '暂无 Kidoo 项目'}
      />
    );
  }

  return (
    <MultiSelectDialog
      isOpen
      title="选择镜头"
      items={shotItems}
      selectedIds={selectedShotIds}
      onChange={setSelectedShotIds}
      onConfirm={handleConfirmShots}
      onClose={onClose}
      searchPlaceholder="搜索镜头 / 序列"
      emptyText={shotsLoading ? '加载中…' : '该项目暂无镜头'}
    />
  );
};
