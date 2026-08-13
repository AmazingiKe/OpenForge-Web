/**
 * VendorPanel 主组件
 * 职责：调用 useVendorPanel，渲染 Header + ProjectInfo + VendorTable
 */
import React, { memo } from 'react';
import { Briefcase } from 'lucide-react';
import { useVendorPanel } from './useVendorPanel';
import { VendorPanelHeader } from './VendorPanelHeader';
import { ProjectInfo } from './ProjectInfo';
import { VendorTable } from './VendorTable';
import { DeleteConfirmDialog } from './DeleteConfirmDialog';
import type { VendorPanelProps } from './types';

export const VendorPanel = memo<VendorPanelProps>((props) => {
  const {
    selectedProjectId,
    selectedProject,
    groupedTasks,
    flatTasks,
    projectStats,
    filteredOutsourceCategories,
    vendorTypeCategories,
    collapsedGroups,
    deletingId,
    setDeletingId,
    handleCreateTask,
    updateUnitField,
    updateDetailField,
    toggleGroup,
    handleDelete,
    getOutsourceCategoryInfo,
    filterVendorsByCategory,
    users,
  } = useVendorPanel(props);

  return (
    <div className="flex-1 flex flex-col bg-surface-elevated overflow-hidden font-sans relative min-h-0">
      <VendorPanelHeader
        selectedProject={selectedProject}
        projectStats={projectStats}
        onCreateTask={handleCreateTask}
        selectedProjectId={selectedProjectId}
      />

      <div className="flex-1 flex flex-col min-w-0 bg-surface-elevated overflow-hidden">
        {selectedProject && (
          <ProjectInfo project={selectedProject} users={users} />
        )}

        {selectedProject ? (
          <VendorTable
            groupedTasks={groupedTasks}
            collapsedGroups={collapsedGroups}
            onToggleGroup={toggleGroup}
            onUpdateUnitField={updateUnitField}
            onUpdateDetailField={updateDetailField}
            onDeleteClick={setDeletingId}
            getOutsourceCategoryInfo={getOutsourceCategoryInfo}
            filterVendorsByCategory={filterVendorsByCategory}
            filteredOutsourceCategories={filteredOutsourceCategories}
            vendorTypeCategories={vendorTypeCategories}
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-text-muted">
            <Briefcase size={64} className="mb-6 opacity-10" />
            <p className="font-bold text-text-muted text-lg">请先选择一个进行中的项目</p>
            <p className="text-sm mt-2">在左上角下拉菜单中选择对应项目查看外包流水</p>
          </div>
        )}
      </div>

      <DeleteConfirmDialog
        isOpen={!!deletingId}
        onConfirm={handleDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
});
