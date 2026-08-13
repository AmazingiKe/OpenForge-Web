import { Project } from '@/shared/types';

/**
 * 活跃项目按创建时间降序排序（最新创建在前）
 * 职责：唯一的"项目默认排序"规则；顶栏选择器与冷启动回落共用
 * 可替换性：排序规则若调整，仅改此处
 */
export function sortActiveProjectsByCreatedDesc(projects: Project[]): Project[] {
  return projects
    .filter((p) => p.isActive)
    .sort((a, b) => {
      let timeA = 0;
      if (a.createdAt) {
        timeA = new Date(a.createdAt).getTime();
      }
      let timeB = 0;
      if (b.createdAt) {
        timeB = new Date(b.createdAt).getTime();
      }
      return timeB - timeA;
    });
}

/**
 * 选取默认项目：最新创建的活跃项目；无活跃项目则 null
 * 场景：localStorage 中上次项目失效时的回落目标
 */
export function pickDefaultProject(projects: Project[]): Project | null {
  const sorted = sortActiveProjectsByCreatedDesc(projects);
  if (sorted.length === 0) {
    return null;
  }
  return sorted[0];
}
