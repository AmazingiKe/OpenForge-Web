/**
 * useAdFlowUrlSync
 * 职责：URL `/adflow/project/:uuid` ↔ Provider.currentProjectId 双向同步
 * 场景：AdFlowShell 内调用，深链/收藏夹/分享链接打开即定位项目
 * 可替换性：把路由层与状态层解耦，Provider 不感知 React Router
 *
 * 同步规则：
 *   - URL → State：URL 带 uuid 且与当前不同 → switchProject(uuid)
 *   - State → URL：currentProjectId 改变（来自下拉切换/新建/归档）→ replace 到对应路径
 *   - 无项目：跳回 /adflow（去掉 uuid 段）
 */
import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAdFlow } from '../AdFlowProvider';
import { ROUTES, adflowProjectPath } from '@/routes/constants';

export function useAdFlowUrlSync() {
  const { uuid } = useParams<{ uuid?: string }>();
  const navigate = useNavigate();
  const { currentProjectId, switchProject, isLoading } = useAdFlow();

  // 避免「URL → State → URL」回环：记录上一次同步的来源
  const lastUuidRef = useRef<string | undefined>(undefined);
  const lastCurrentRef = useRef<string | null>(null);

  // URL → State
  useEffect(() => {
    if (isLoading) return;
    if (uuid && uuid !== currentProjectId) {
      lastUuidRef.current = uuid;
      switchProject(uuid);
    }
  }, [uuid, currentProjectId, isLoading, switchProject]);

  // State → URL
  useEffect(() => {
    if (isLoading) return;
    if (currentProjectId === lastCurrentRef.current) return;
    lastCurrentRef.current = currentProjectId;

    if (currentProjectId) {
      // 已在目标路径就不重复 push（replace 仍会触发 history 警告）
      if (currentProjectId !== uuid) {
        navigate(adflowProjectPath(currentProjectId), { replace: true });
      }
    } else if (uuid) {
      // 无项目（如全部归档）→ 回到无 uuid 的 /adflow
      navigate(ROUTES.ADFLOW, { replace: true });
    }
  }, [currentProjectId, uuid, navigate, isLoading]);
}
