/**
 * 职责: 项目雷达类型 - 仅 re-export shared 单一定义
 * 场景: 兼容历史 import 路径 `@/features/salvage/types/project`
 * 可替换性: 单一住所在 `@/shared/types/salvage`，本文件零本地定义
 */

export type {
  LiveStatus,
  SalvageStage,
  ProjectEntry,
  IndexStatus,
} from "@/shared/types/salvage";
