/**
 * AdFlowShell
 * 职责：AdFlow 页面布局根 + 弹窗 / 编辑任务 ID 协调 + 注入 TopBar 槽位
 * 场景：AdFlowPage 内紧贴 Provider 下方
 * 可替换性：弹窗 open 状态收敛到本组件；TopBar 内容通过 useTopBarSlot 注入，机制层无侵入
 */
import { useMemo, useState } from 'react';
import { useAdFlow } from '../AdFlowProvider';
import { useToast } from '@/shared/components/Toast';
import { TagPool } from './TagPool';
import { AdFlowGantt } from './AdFlowGantt';
import { ProjectFormDialog } from './dialogs/ProjectFormDialog';
import { TagManagerDialog } from './dialogs/TagManagerDialog';
import { TaskEditDialog } from './dialogs/TaskEditDialog';
import { MarkerEditDialog } from './dialogs/MarkerEditDialog';
import { ArchivedProjectDialog } from './dialogs/ArchivedProjectDialog';
import { AdFlowProjectMenu } from './topbar/AdFlowProjectMenu';
import { AdFlowTopBarActions } from './topbar/AdFlowTopBarActions';
import { useExportGantt } from '../hooks/useExportGantt';
import { useAdFlowUrlSync } from '../hooks/useAdFlowUrlSync';
import { useAdFlowAutoRefresh } from '../hooks/useAdFlowAutoRefresh';
import { useAdFlowHotkeys } from '../hooks/useAdFlowHotkeys';
import { useTopBarSlot } from '@/shared/components/TopBarSlots';
import { PageLoader } from '@/shared/components/Loading';
import type { AdFlowWatermarkCorner } from '../constants';

type DialogKind = 'create-project' | 'project-settings' | 'tag-manager' | null;

export function AdFlowShell() {
  const { isLoading, currentProject, switchProject, archiveProject, updateProject, refreshProjects, recordMutation } = useAdFlow();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [settingsTargetId, setSettingsTargetId] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [archivedTargetId, setArchivedTargetId] = useState<string | null>(null);
  const [markerDialog, setMarkerDialog] = useState<
    | { mode: 'create'; defaultDate: string }
    | { mode: 'edit'; markerId: string }
    | null
  >(null);
  const { exportImage } = useExportGantt();
  const toast = useToast();
  useAdFlowUrlSync();
  useAdFlowAutoRefresh({
    // 弹窗打开 / 任务/标记编辑中 → 跳过刷新，避免冲掉用户正在编辑的状态
    shouldSkip: () =>
      dialog !== null ||
      editingTaskId !== null ||
      markerDialog !== null ||
      archivedTargetId !== null,
  });
  useAdFlowHotkeys({
    onCreateProject: () => setDialog('create-project'),
  });

  const closeDialog = () => {
    setDialog(null);
    setSettingsTargetId(null);
  };

  const handleArchiveProject = async (projectId: string) => {
    try {
      await archiveProject(projectId);
      recordMutation({
        label: '归档项目',
        forward: async () => { await archiveProject(projectId); },
        inverse: async () => {
          await updateProject(projectId, { isActive: true });
          await refreshProjects();
          switchProject(projectId);
        },
      });
      toast.success('已归档（可撤销）');
    } catch (err) {
      console.error('[AdFlow] 归档项目失败', err);
      toast.error('归档失败');
    }
  };

  // 水印位置 + 分辨率倍率由 TopBarActions 弹窗注入
  const handleExport = (corner: AdFlowWatermarkCorner, pixelRatio: number) => {
    if (!currentProject) return;
    const name = currentProject.name || 'adflow';
    exportImage(name, { corner, pixelRatio });
  };

  // ---- TopBar 槽位注入 ----
  // 视觉对齐 forge flow：项目下拉 + 细分割线 + 导出 icon → 都进 right 槽，紧贴 UserMenu 左
  const rightNode = useMemo(
    () => (
      <>
        <AdFlowTopBarActions onExport={handleExport} />
        <AdFlowProjectMenu
          onCreateProject={() => setDialog('create-project')}
          onOpenActiveSettings={(projectId) => {
            setSettingsTargetId(projectId);
            setDialog('project-settings');
          }}
          onArchiveProject={handleArchiveProject}
          onOpenArchivedSettings={(projectId) => setArchivedTargetId(projectId)}
        />
        <div className="h-3 w-px bg-neutral-pale dark:bg-surface-border" />
      </>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleExport 闭包仅依赖 currentProject
    [currentProject, switchProject],
  );

  const topBarPortals = useTopBarSlot({ right: rightNode });

  if (isLoading) {
    return <PageLoader mode="lottie" />;
  }

  return (
    <div className="h-full flex flex-col bg-slate-100 min-h-0">
      {/* portal 投递 TopBar 槽位：fiber 锚定本组件树，AdFlowProvider Context 可达；DOM 出现在 TopBar */}
      {topBarPortals}
      <div className="flex flex-1 min-h-0">
        <TagPool onOpenTagManager={() => setDialog('tag-manager')} />
        <main className="flex-1 flex flex-col bg-white overflow-hidden">
          <AdFlowGantt
            onEditTask={(id) => setEditingTaskId(id)}
            onCreateMarker={(defaultDate) =>
              setMarkerDialog({ mode: 'create', defaultDate })
            }
            onEditMarker={(markerId) =>
              setMarkerDialog({ mode: 'edit', markerId })
            }
            onCreateProject={() => setDialog('create-project')}
          />
        </main>
      </div>

      <ProjectFormDialog
        mode="create"
        isOpen={dialog === 'create-project'}
        onClose={closeDialog}
      />
      <ProjectFormDialog
        mode="edit"
        isOpen={dialog === 'project-settings'}
        onClose={closeDialog}
        targetProjectId={settingsTargetId}
      />
      <TagManagerDialog
        isOpen={dialog === 'tag-manager'}
        onClose={closeDialog}
      />
      <TaskEditDialog
        taskId={editingTaskId}
        onClose={() => setEditingTaskId(null)}
      />
      <MarkerEditDialog
        state={markerDialog}
        onClose={() => setMarkerDialog(null)}
      />
      <ArchivedProjectDialog
        projectId={archivedTargetId}
        onClose={() => setArchivedTargetId(null)}
      />
    </div>
  );
}
