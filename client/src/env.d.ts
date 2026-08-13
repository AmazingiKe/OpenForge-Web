/**
 * 构建期注入常量 (来源: 根 VERSION + build-info.json, 经 vite.config.ts define 替换)
 * 真源生成器: deploy/pusher/domains/release_meta/build_info.py (push_kitool release build-info)
 */
/** 语义版本号 (CalVer: YYYY.MAJOR.PATCH) */
declare const __APP_VERSION__: string;
/** 构建指纹 UUID, 每次 build 必变, 用于热更新检测 */
declare const __BUILD_UUID__: string;
/** 构建时刻 ISO 字符串 */
declare const __BUILT_AT__: string;
/** 构建对应的 git commit (短 sha), 可能为空 */
declare const __GIT_COMMIT__: string;

/** @deprecated 改用 __APP_VERSION__ */
declare const __FORGE_VERSION__: string;
/** 应用展示名 (来自 .env FORGE_APP_NAME) */
declare const __FORGE_APP_NAME__: string;
