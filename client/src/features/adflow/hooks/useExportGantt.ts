/**
 * useExportGantt
 * 职责：把当前甘特画布导出为 PNG（含项目名水印）
 * 场景：顶栏「导出」按钮
 * 可替换性：依赖 html-to-image（npm，不走 CDN）；切换至 SVG 导出仅替换本 hook
 *
 * 关键设计：
 *   1) 滤镜抑制——html-to-image 无法完整渲染 backdrop-filter，
 *      会导致导出图「模糊溢出 / 边缘渗色」。导出前暂存并清空画布内所有
 *      inline filter / backdrop-filter，截图完毕恢复，保证视觉无副作用。
 *   2) 字体内联缓存——html-to-image 默认每次导出都重新抓取并 base64 化
 *      6 个 HarmonyOS ttf（每个数 MB），是「导出慢」主因。这里用模块级缓存
 *      只算一次 fontEmbedCSS，后续导出复用。
 *   3) 水印——导出前往画布角落临时注入项目名角标，截完即拆，零屏幕副作用。
 */
import { useCallback, useState } from 'react';
import { getFontEmbedCSS, toPng } from 'html-to-image';
import { useToast } from '@/shared/components/Toast';
import {
  ADFLOW_DEFAULT_EXPORT_PIXEL_RATIO,
  ADFLOW_DEFAULT_WATERMARK_CORNER,
  ADFLOW_WATERMARK_BRAND,
  ADFLOW_WATERMARK_SEPARATOR,
  type AdFlowWatermarkCorner,
} from '../constants';

// 浏览器 canvas 单边像素上限的保守值（Chrome/Safari 多在 16384~32767，取下界兜底）
const MAX_EXPORT_DIMENSION_PX = 16384;

interface SavedFilter {
  el: HTMLElement;
  backdropFilter: string;
  webkitBackdropFilter: string;
  filter: string;
}

interface ExportOptions {
  // 水印落点（缺省取默认右下）
  corner?: AdFlowWatermarkCorner;
  // 水印文案（缺省取 fileName，即项目名）
  watermarkText?: string;
  // 导出分辨率倍率（缺省取默认档位；超画布上限时自动降档）
  pixelRatio?: number;
}

// 依画布尺寸把请求倍率夹紧到浏览器 canvas 上限内，返回安全倍率（<1 时锁 1）
function resolveSafePixelRatio(canvas: HTMLElement, requested: number): number {
  const baseWidth = canvas.scrollWidth;
  const baseHeight = canvas.scrollHeight;
  let maxByWidth = requested;
  if (baseWidth > 0) maxByWidth = MAX_EXPORT_DIMENSION_PX / baseWidth;
  let maxByHeight = requested;
  if (baseHeight > 0) maxByHeight = MAX_EXPORT_DIMENSION_PX / baseHeight;
  const capped = Math.min(requested, maxByWidth, maxByHeight);
  // 向下取一位小数，且不低于 1（保证至少 1x 出图）
  return Math.max(1, Math.floor(capped * 10) / 10);
}

// 字体内联 CSS 模块级缓存：跨多次导出复用，避免重复抓取 ttf
let fontEmbedCache: string | null = null;

async function resolveFontEmbedCss(node: HTMLElement): Promise<string> {
  if (fontEmbedCache === null) {
    fontEmbedCache = await getFontEmbedCSS(node);
  }
  return fontEmbedCache;
}

// 暂存并清空画布内所有滤镜，返回恢复函数
function suppressFilters(canvas: HTMLElement): () => void {
  const targets = canvas.querySelectorAll<HTMLElement>('*');
  const saved: SavedFilter[] = [];

  // 包含画布自身
  [canvas, ...Array.from(targets)].forEach((el) => {
    const cs = el.style;
    const hasBackdrop = cs.backdropFilter || cs.getPropertyValue('-webkit-backdrop-filter');
    const hasFilter = cs.filter;
    if (!hasBackdrop && !hasFilter) return;
    saved.push({
      el,
      backdropFilter: cs.backdropFilter,
      webkitBackdropFilter: cs.getPropertyValue('-webkit-backdrop-filter'),
      filter: cs.filter,
    });
    cs.backdropFilter = 'none';
    cs.setProperty('-webkit-backdrop-filter', 'none');
    cs.filter = 'none';
  });

  return () => {
    saved.forEach((s) => {
      s.el.style.backdropFilter = s.backdropFilter;
      s.el.style.setProperty('-webkit-backdrop-filter', s.webkitBackdropFilter);
      s.el.style.filter = s.filter;
    });
  };
}

// 底部留白条高度：导出时给画布撑出一条干净白边，水印独占此区，不压最后一行任务
const WATERMARK_BAND_HEIGHT_PX = 48;
// 水印距图边内缩
const WATERMARK_INSET_PX = 16;
// 水印字号
const WATERMARK_FONT_SIZE_PX = 15;
// 水印字重：900 = HarmonyOS Sans Black（最粗的真实字重文件）
const WATERMARK_FONT_WEIGHT = '900';

// 注入项目名水印角标，返回移除函数（落在底部留白条的对应底角）
function injectWatermark(
  canvas: HTMLElement,
  text: string,
  corner: AdFlowWatermarkCorner,
): () => void {
  const mark = document.createElement('div');
  mark.textContent = text;
  const isLeft = corner === 'bottom-left';
  Object.assign(mark.style, {
    position: 'absolute',
    bottom: `${WATERMARK_INSET_PX}px`,
    left: isLeft ? `${WATERMARK_INSET_PX}px` : 'auto',
    right: isLeft ? 'auto' : `${WATERMARK_INSET_PX}px`,
    // 显式锁定全局字体栈（HarmonyOS Sans），不靠继承，避免导出时样式重算翻车
    fontFamily: 'var(--font-sans)',
    fontSize: `${WATERMARK_FONT_SIZE_PX}px`,
    fontWeight: WATERMARK_FONT_WEIGHT,
    letterSpacing: '0.05em',
    color: 'rgba(100, 116, 139, 0.6)', // slate-500 半透明，不抢主体
    pointerEvents: 'none',
    zIndex: '999',
    whiteSpace: 'nowrap',
  });
  // 水印用 absolute 定位，需画布是定位上下文（画布平时为 static）；
  // 同时底部撑出留白条，水印落在白条里避免与任务行重叠
  const prevPosition = canvas.style.position;
  const prevPaddingBottom = canvas.style.paddingBottom;
  canvas.style.position = 'relative';
  canvas.style.paddingBottom = `${WATERMARK_BAND_HEIGHT_PX}px`;
  canvas.appendChild(mark);
  return () => {
    canvas.removeChild(mark);
    canvas.style.position = prevPosition;
    canvas.style.paddingBottom = prevPaddingBottom;
  };
}

export function useExportGantt() {
  const [exporting, setExporting] = useState(false);
  const toast = useToast();

  const exportImage = useCallback(
    async (fileName: string, options?: ExportOptions) => {
      const canvas = document.querySelector<HTMLElement>('[data-adflow-gantt-canvas]');
      if (!canvas) {
        toast.warning('画布未就绪');
        return;
      }
      const corner = options?.corner ?? ADFLOW_DEFAULT_WATERMARK_CORNER;
      // 最终水印 = 品牌前缀 · 项目名
      const projectLabel = options?.watermarkText ?? fileName;
      const watermarkText = `${ADFLOW_WATERMARK_BRAND}${ADFLOW_WATERMARK_SEPARATOR}${projectLabel}`;
      setExporting(true);
      const restoreFilters = suppressFilters(canvas);
      const removeWatermark = injectWatermark(canvas, watermarkText, corner);
      try {
        // 分辨率倍率：取选定档位，超画布上限时自动降档并提示
        const requestedRatio = options?.pixelRatio ?? ADFLOW_DEFAULT_EXPORT_PIXEL_RATIO;
        const safeRatio = resolveSafePixelRatio(canvas, requestedRatio);
        if (safeRatio < requestedRatio) {
          toast.warning(`画布过大，分辨率已自动降至 ${safeRatio}x`);
        }
        const fontEmbedCSS = await resolveFontEmbedCss(canvas);
        const dataUrl = await toPng(canvas, {
          backgroundColor: '#ffffff',
          pixelRatio: safeRatio,
          fontEmbedCSS,
        });
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `${fileName}.png`;
        link.click();
        toast.success('已导出');
      } catch (err) {
        console.error('[AdFlow] 导出失败', err);
        toast.error('导出失败');
      } finally {
        removeWatermark();
        restoreFilters();
        setExporting(false);
      }
    },
    [toast],
  );

  return { exportImage, exporting };
}
