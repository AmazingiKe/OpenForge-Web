import path from "path";
import { existsSync, readFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// 根 VERSION + build-info.json 是版本号唯一真源
// build-info.json 由 deploy/pusher/domains/release_meta/build_info.py 生成 (pusher 推送前自动跑)
// dev/CI 缺失时降级到 dev 占位, 不阻断启动
const REPO_ROOT = path.resolve(__dirname, "..");
const VERSION_FILE = path.resolve(REPO_ROOT, "VERSION");
const BUILD_INFO_FILE = path.resolve(REPO_ROOT, "build-info.json");

interface BuildInfoShape {
  version: string;
  buildUuid: string;
  builtAt: string;
  gitCommit: string;
}

function readAppVersion(): string {
  if (existsSync(VERSION_FILE)) return readFileSync(VERSION_FILE, "utf8").trim();
  return "0.0.0-dev";
}

function readBuildInfo(): BuildInfoShape {
  if (existsSync(BUILD_INFO_FILE)) {
    return JSON.parse(readFileSync(BUILD_INFO_FILE, "utf8")) as BuildInfoShape;
  }
  return {
    version: readAppVersion(),
    buildUuid: "dev-no-build-info",
    builtAt: new Date().toISOString(),
    gitCommit: "",
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const buildInfo = readBuildInfo();
  const uploadsProxyTarget = env.FORGE_UPLOADS_PROXY_TARGET || "http://127.0.0.1:80";
  const uploadsProxyHost = env.FORGE_UPLOADS_PROXY_HOST || "localhost";
  const kidooFilesProxyTarget = env.FORGE_KIDOO_FILES_PROXY_TARGET || "http://127.0.0.1:8000";
  // HTML 模板 %FORGE_VERSION% 仍走 env 替换链, 强制覆盖确保来源唯一 (根 VERSION)
  process.env.FORGE_VERSION = buildInfo.version;
  return {
    server: {
      port: 25566,
      host: "0.0.0.0",
      allowedHosts: true,
      proxy: {
        // Salvage Service（独立 Go 进程，:9870）—— 必须排在 /api/ 之前匹配
        // 前端调用 /api/salvage/v1/* 会被重写为后端原生 /api/v1/*
        // 这样既不动 forge_server 的 /api/v1 命名空间，也不动 Go 服务本身路由
        "/api/salvage/v1/": {
          target: "http://127.0.0.1:9870",
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/salvage\/v1/, "/api/v1"),
          configure: (proxy) => {
            proxy.on("error", (err, req, res) => {
              console.error("[vite proxy /api/salvage/v1 error]", req?.url, err?.message);
              if (res && !res.headersSent) {
                res.writeHead(502, { "Content-Type": "text/plain" });
                res.end(`Proxy error: ${err?.message || err}`);
              }
            });
          },
        },
        // Salvage Service SSE 流（保持长连接，禁用 buffering）
        "/api/salvage/sse/v1/": {
          target: "http://127.0.0.1:9870",
          changeOrigin: true,
          ws: false,
          rewrite: (p) => p.replace(/^\/api\/salvage\/sse\/v1/, "/api/v1"),
          configure: (proxy) => {
            proxy.on("proxyRes", (proxyRes) => {
              // 防止任何中间层 buffer SSE 帧
              proxyRes.headers["x-accel-buffering"] = "no";
            });
            proxy.on("error", (err, req, res) => {
              console.error("[vite proxy /api/salvage/sse error]", req?.url, err?.message);
              if (res && !res.headersSent) {
                res.writeHead(502, { "Content-Type": "text/plain" });
                res.end(`Proxy error: ${err?.message || err}`);
              }
            });
          },
        },
        "/api/": {
          target: "http://127.0.0.1:8000",
          changeOrigin: true,
          // 暴露 proxy 内部错误到 vite 终端，便于排查 502 / socket hang up
          configure: (proxy) => {
            proxy.on("error", (err, req, res) => {
              console.error("[vite proxy /api error]", req?.url, err?.message);
              if (res && !res.headersSent) {
                res.writeHead(502, { "Content-Type": "text/plain" });
                res.end(`Proxy error: ${err?.message || err}`);
              }
            });
          },
        },
        // 用户上传资源（头像/附件等）可由本地 nginx 或其他文件服务提供。
        // 公开版不绑定具体域名，通过 FORGE_UPLOADS_PROXY_* 配置目标服务。
        "/uploads/": {
          target: uploadsProxyTarget,
          changeOrigin: true,
          headers: { Host: uploadsProxyHost },
          configure: (proxy) => {
            proxy.on("error", (err, req, res) => {
              console.error("[vite proxy /uploads error]", req?.url, err?.message);
              if (res && !res.headersSent) {
                res.writeHead(502, { "Content-Type": "text/plain" });
                res.end(`Proxy error: ${err?.message || err}`);
              }
            });
          },
        },
        "/wecom-service-api/": {
          target: "http://127.0.0.1:21868",
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/wecom-service-api/, "/api/v1"),
        },
        // Kidoo 文件服务：缩略图/视频路径 /files_ser/project/... 代理到 Kidoo 服务器
        "/files_ser/": {
          target: kidooFilesProxyTarget,
          changeOrigin: true,
        },
      },
    },
    preview: {
    port: 25565,
    host: '0.0.0.0',
    },
    envPrefix: ['VITE_', 'FORGE_'],
    plugins: [react()],
    define: {
      "process.env.API_KEY": JSON.stringify(env.GEMINI_API_KEY),
      "process.env.GEMINI_API_KEY": JSON.stringify(env.GEMINI_API_KEY),
      "__APP_VERSION__": JSON.stringify(buildInfo.version),
      "__BUILD_UUID__": JSON.stringify(buildInfo.buildUuid),
      "__BUILT_AT__": JSON.stringify(buildInfo.builtAt),
      "__GIT_COMMIT__": JSON.stringify(buildInfo.gitCommit),
      // 兼容旧引用 (后续可统一迁到 __APP_VERSION__ 再清理)
      "__FORGE_VERSION__": JSON.stringify(buildInfo.version),
      "__FORGE_APP_NAME__": JSON.stringify(env.FORGE_APP_NAME || "DCP Forge"),
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src"),
      },
    },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, "index.html"),
          dcc: path.resolve(__dirname, "dcc.html"),
        },
      },
    },
  };
});
