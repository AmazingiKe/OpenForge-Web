/**
 * 任务创建策略注册表
 * 职责: 按 TaskCategory 注册各业务策略 (前端镜像后端 DetailServiceFactory._services)
 * 场景: 机制层按当前 category 取策略, 零 if-else 硬编码
 * 可替换性: 新增业务只在此登记一行
 */
import type { TaskCategory } from '../../types';
import type { TaskStrategy } from '../types';
import { productionStrategy } from './production';
import { outsourceStrategy } from './outsource';
import { internalStrategy } from './internal';
import { extraStrategy } from './extra';

export const STRATEGIES: Partial<Record<TaskCategory, TaskStrategy>> = {
  Production: productionStrategy,
  Outsource: outsourceStrategy,
  General: internalStrategy, // General Tab = 内部事务 (INTERNAL)
  Extra: extraStrategy,
};
