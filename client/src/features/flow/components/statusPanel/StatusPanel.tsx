/**
 * StatusPanel 主组件
 * 职责：调用 useStatusPanel，渲染 Header + PersonalView / TeamView
 */
import React, { memo } from 'react';
import { useStatusPanel } from './useStatusPanel';
import { StatusPanelHeader } from './StatusPanelHeader';
import { PersonalView } from './PersonalView';
import { TeamView } from './TeamView';
import type { StatusPanelProps } from './types';

export const StatusPanel = memo<StatusPanelProps>((props) => {
  const {
    mode,
    setMode,
    canViewTeam,
    statusProjectId,
    setStatusProjectId,
    viewedUserId,
    setViewedUserId,
    initialUserId,
    currentWeekStart,
    setCurrentWeekStart,
    statusAdviceResults,
    statusAdviceLoading,
    statusAdviceError,
    isDatePickerOpen,
    setIsDatePickerOpen,
    pickerDate,
    setPickerDate,
    datePickerRef,
    calendarDays,
    aggregateSummary,
    currentUser,
    personalStats,
    personalChartData,
    vitalityMetrics,
    groupedTeamStats,
    STATUS_MAP,
    getDeptStyle,
    handleMemberClick,
    getDepartmentById,
    getCareerLevelById,
    workUnitViews,
    projects,
  } = useStatusPanel(props);

  return (
    <div className="flex-1 flex flex-col bg-surface-elevated font-sans select-none min-h-0">
      <StatusPanelHeader
        mode={mode}
        setMode={setMode}
        canViewTeam={canViewTeam}
        projects={projects}
        statusProjectId={statusProjectId}
        setStatusProjectId={setStatusProjectId}
        viewedUserId={viewedUserId}
        setViewedUserId={setViewedUserId}
        initialUserId={initialUserId}
        currentWeekStart={currentWeekStart}
        setCurrentWeekStart={setCurrentWeekStart}
        isDatePickerOpen={isDatePickerOpen}
        setIsDatePickerOpen={setIsDatePickerOpen}
        pickerDate={pickerDate}
        setPickerDate={setPickerDate}
        datePickerRef={datePickerRef}
        calendarDays={calendarDays}
        aggregateSummary={aggregateSummary}
      />

      <div className="flex-1 overflow-y-auto p-8 bg-surface-base/30">
        <div className="max-w-7xl mx-auto">
          {mode === 'me' ? (
            <PersonalView
              currentUser={currentUser}
              personalStats={personalStats}
              statusAdviceResults={statusAdviceResults}
              statusAdviceLoading={statusAdviceLoading}
              statusAdviceError={statusAdviceError}
              personalChartData={personalChartData}
              STATUS_MAP={STATUS_MAP}
              projects={projects}
              getDepartmentById={getDepartmentById}
              getCareerLevelById={getCareerLevelById}
            />
          ) : (
            <TeamView
              aggregateSummary={aggregateSummary}
              vitalityMetrics={vitalityMetrics}
              groupedTeamStats={groupedTeamStats}
              getDeptStyle={getDeptStyle}
              getDepartmentById={getDepartmentById}
              getCareerLevelById={getCareerLevelById}
              handleMemberClick={handleMemberClick}
              currentWeekStart={currentWeekStart}
              workUnitViews={workUnitViews}
            />
          )}
        </div>
      </div>
    </div>
  );
});
