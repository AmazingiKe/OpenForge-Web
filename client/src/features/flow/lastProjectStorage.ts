import { Project } from '@/shared/types';
import { pickDefaultProject } from '@/shared/utils/pickDefaultProject';

/**
 * 当前项目的本地持久化
 * 职责：记住"这台设备上次看的项目"，冷启动恢复
 * 设计：用 localStorage 而非服务端偏好——当前项目是设备级导航态，
 *      不应跨设备同步（个人偏好留给真正的跨设备配置）
 */

// localStorage 键（模块私有，不外泄）
const LAST_PROJECT_ID_KEY = 'flow:last-project-id';

/** 读取上次项目 id；localStorage 不可用（隐私模式等）时返回 null */
export function readLastProjectId(): string | null {
  try {
    return localStorage.getItem(LAST_PROJECT_ID_KEY);
  } catch {
    return null;
  }
}

/** 写入当前项目 id；localStorage 不可用时静默跳过 */
export function writeLastProjectId(projectId: string): void {
  try {
    localStorage.setItem(LAST_PROJECT_ID_KEY, projectId);
  } catch {
    // 持久化失败不影响当前会话使用
  }
}

/**
 * 冷启动解析当前项目 id
 * 优先级：上次项目（仍活跃）→ 最新活跃项目 → null（无任何活跃项目）
 */
export function resolveInitialProjectId(projects: Project[]): string | null {
  const lastId = readLastProjectId();
  if (lastId) {
    const last = projects.find((p) => p.id === lastId);
    if (last && last.isActive) {
      return last.id;
    }
  }
  const fallback = pickDefaultProject(projects);
  if (!fallback) {
    return null;
  }
  return fallback.id;
}
