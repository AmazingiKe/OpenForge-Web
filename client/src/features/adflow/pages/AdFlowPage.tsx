/**
 * AdFlowPage
 * 职责：AdFlow 模块路由出口
 * 场景：主 SPA 路由 /adflow
 * 可替换性：iframe 时代已结束，本页面纯组合 Provider + Shell；后续业务扩展不动本文件
 */
import { useParams } from 'react-router-dom';
import { AdFlowProvider } from '../AdFlowProvider';
import { AdFlowShell } from '../components/AdFlowShell';

export default function AdFlowPage() {
  // URL `/adflow/project/:uuid` → 首屏深链定位，避免先选 list[0] 再切换的闪烁
  const { uuid } = useParams<{ uuid?: string }>();

  return (
    <AdFlowProvider initialProjectId={uuid ?? null}>
      <AdFlowShell />
    </AdFlowProvider>
  );
}
