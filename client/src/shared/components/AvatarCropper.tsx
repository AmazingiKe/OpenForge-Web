import React, { useRef } from 'react';
import { Cropper, CropperRef, CircleStencil } from 'react-advanced-cropper';
import 'react-advanced-cropper/dist/style.css';
import { Check, X, Loader2 } from 'lucide-react';

/**
 * 通用头像裁剪弹窗 (AvatarCropper)
 *
 * 职责 (机制): 给一张图 → 圆形 1:1 裁剪 → 吐出方图 webp Blob
 * 场景: AvatarUploader 选图后的裁剪步; 任何"先框选再上传"的头像/封面场景
 * 可替换性 (策略):
 *   - 输出尺寸 outputSize / 框形由 prop 注入, 业务不写死
 *   - 弹窗壳与全站 dialog 视觉对齐; 切 UI 库只改本文件
 */

export interface AvatarCropperProps {
  /** 是否展开 */
  open: boolean;
  /** 待裁剪图源 (objectURL); 为空不渲染 cropper */
  src: string | null;
  /** 输出方图边长 px, 默认 512 (后端仍会 resize, 此处只保证清晰度上限) */
  outputSize?: number;
  /** 处理中态 (上传时禁用按钮 + 转圈) */
  busy?: boolean;
  /** 确认裁剪: 回传方图 webp Blob */
  onConfirm: (blob: Blob) => void;
  /** 取消: 调用方负责释放 objectURL + 关闭 */
  onCancel: () => void;
}

const DEFAULT_OUTPUT_SIZE = 512;

export const AvatarCropper: React.FC<AvatarCropperProps> = ({
  open,
  src,
  outputSize = DEFAULT_OUTPUT_SIZE,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const cropperRef = useRef<CropperRef>(null);

  if (!open || !src) return null;

  const handleConfirm = () => {
    // 取裁剪区域为定尺方图画布, 转 webp Blob 交给上层上传
    const canvas = cropperRef.current?.getCanvas({
      width: outputSize,
      height: outputSize,
    });
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        if (blob) onConfirm(blob);
      },
      'image/webp',
      0.92
    );
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-[420px] overflow-hidden flex flex-col animate-in fade-in zoom-in duration-200">
        {/* 标题 */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 dark:border-gray-700">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">裁剪头像</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
            aria-label="取消"
          >
            <X size={18} />
          </button>
        </div>

        {/* 裁剪区 */}
        <div className="bg-gray-900" style={{ height: 320 }}>
          <Cropper
            ref={cropperRef}
            src={src}
            className="h-full w-full"
            stencilComponent={CircleStencil}
            stencilProps={{ aspectRatio: 1 }}
          />
        </div>

        {/* 操作栏 */}
        <div className="flex gap-3 px-5 py-3 border-t border-gray-100 dark:border-gray-700">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex-1 py-2 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 font-bold text-xs transition-colors disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy}
            className="flex-1 py-2 inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs transition-colors disabled:opacity-60"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {busy ? '上传中' : '确认裁剪'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AvatarCropper;
