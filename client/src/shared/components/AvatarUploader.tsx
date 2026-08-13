import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Trash2, Loader2 } from 'lucide-react';
import Avatar from './Avatar';
import AvatarCropper from './AvatarCropper';

/**
 * 通用头像上传控件
 *
 * 职责（机制）: 文件选择 / 预览 / 拖拽 / 上传 / 删除 / 进度态
 * 场景: 个人设置头像 / 管理员代上传 / 供应商 Logo / 项目封面 等
 * 可替换性（策略）:
 *   - 实际上传/删除逻辑由 props 注入, 控件本身不知道是哪个用户/资源
 *   - 无 value 时回落到 Avatar 组件 (boring-avatars 确定性 SVG), seed 由 props.seed 决定
 */

export interface AvatarUploaderProps {
  /** 当前头像 URL (可直接给 <img src>) */
  value?: string | null;
  /** 控件视觉边长 (px), 默认 96 */
  size?: number;
  /** 客户端最大字节数预校验 (服务端会再校验一次, 默认 5MB) */
  maxBytes?: number;
  /** 允许的 MIME (传给 <input accept>), 默认图片全收 */
  accept?: string;
  /** boring-avatars 种子 (建议 user.id), 决定无头像时回落 SVG 的图案 */
  seed?: string | null;
  /** 显示名 (用作 alt, seed 缺省时的兜底种子) */
  name?: string | null;
  /** 上传策略: 业务方注入, 返回新头像 URL */
  onUpload: (file: File) => Promise<{ url: string }>;
  /** 删除策略: 业务方注入; 不传则不显示删除按钮 */
  onDelete?: () => Promise<void>;
  /** 上传成功后的回调 (拿新 URL 同步外部状态) */
  onChange?: (url: string | null) => void;
  /** 禁用 (例如未登录 / 无权限) */
  disabled?: boolean;
  /** 选图后是否先进裁剪步 (圆形 1:1), 默认开; false 退回直传 */
  crop?: boolean;
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

export const AvatarUploader: React.FC<AvatarUploaderProps> = ({
  value,
  size = 96,
  maxBytes = DEFAULT_MAX_BYTES,
  accept = 'image/jpeg,image/png,image/webp,image/gif',
  seed = null,
  name = null,
  onUpload,
  onDelete,
  onChange,
  disabled = false,
  crop = true,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'idle' | 'uploading' | 'deleting'>('idle');
  const [error, setError] = useState<string | null>(null);
  // 本地立即预览 (上传成功前先看到图)
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  // 裁剪步图源 (objectURL); 非空即展开 AvatarCropper
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  // 跟踪最新 cropSrc 供卸载时释放, 防内存泄漏
  const cropSrcRef = useRef<string | null>(null);
  useEffect(() => {
    cropSrcRef.current = cropSrc;
  }, [cropSrc]);
  useEffect(() => () => {
    if (cropSrcRef.current) URL.revokeObjectURL(cropSrcRef.current);
  }, []);

  const displayUrl = localPreview || value || null;

  // 关裁剪弹窗 + 释放图源 (确认/取消统一走这)
  const closeCropper = useCallback(() => {
    setCropSrc((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  const handlePick = useCallback(() => {
    if (disabled || busy !== 'idle') return;
    inputRef.current?.click();
  }, [disabled, busy]);

  // 实际上传 (本地预览 + 注入的 onUpload); 裁剪 / 直传两条路最终都汇到这
  const doUpload = useCallback(
    async (file: File) => {
      // 本地预览 (URL.createObjectURL 用完释放)
      const objectUrl = URL.createObjectURL(file);
      setLocalPreview(objectUrl);

      try {
        setBusy('uploading');
        const result = await onUpload(file);
        onChange?.(result.url);
        // 服务端返回后清理本地预览, 让 value (来自外部) 接管
        URL.revokeObjectURL(objectUrl);
        setLocalPreview(null);
      } catch (e: any) {
        URL.revokeObjectURL(objectUrl);
        setLocalPreview(null);
        setError(e?.message || '上传失败');
      } finally {
        setBusy('idle');
      }
    },
    [onUpload, onChange]
  );

  // 选图后: 校验 → 开裁剪步 (crop) 或直传
  const handleFile = useCallback(
    (file: File) => {
      setError(null);

      // 客户端体积预校验, 减少无效请求
      if (file.size > maxBytes) {
        setError(`文件超过 ${Math.round(maxBytes / 1024 / 1024)}MB 上限`);
        return;
      }
      if (!file.type.startsWith('image/')) {
        setError('仅支持图片文件');
        return;
      }

      if (crop) {
        // 进裁剪步; AvatarCropper 确认后回 Blob 再传
        setCropSrc(URL.createObjectURL(file));
        return;
      }
      void doUpload(file);
    },
    [maxBytes, crop, doUpload]
  );

  // 裁剪确认: 方图 webp Blob → File → 上传; 完成 (成功或失败) 后关弹窗
  const handleCropConfirm = useCallback(
    async (blob: Blob) => {
      const file = new File([blob], 'avatar.webp', { type: 'image/webp' });
      await doUpload(file);
      closeCropper();
    },
    [doUpload, closeCropper]
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
      // 允许重复选同一个文件
      e.target.value = '';
    },
    [handleFile]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (disabled || busy !== 'idle') return;
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    },
    [disabled, busy, handleFile]
  );

  const handleDelete = useCallback(async () => {
    if (!onDelete || disabled || busy !== 'idle') return;
    setError(null);
    try {
      setBusy('deleting');
      await onDelete();
      onChange?.(null);
    } catch (e: any) {
      setError(e?.message || '删除失败');
    } finally {
      setBusy('idle');
    }
  }, [onDelete, disabled, busy, onChange]);

  const isBusy = busy !== 'idle';
  const showDelete = !!onDelete && !!displayUrl && !isBusy && !disabled;

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="上传头像"
        onClick={handlePick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePick();
          }
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className={[
          'relative rounded-full overflow-hidden group select-none',
          'border border-[var(--c-border)] bg-[var(--c-surface-2)]',
          disabled || isBusy
            ? 'cursor-not-allowed opacity-60'
            : 'cursor-pointer hover:border-[var(--c-accent)]',
        ].join(' ')}
        style={{ width: size, height: size }}
      >
        {/* 回落策略: 有 URL 用真实图; 没有则 boring-avatars 确定性 SVG */}
        <Avatar
          src={displayUrl}
          name={name}
          seed={seed}
          size={size}
          bordered={false}
          className="w-full h-full"
        />

        {/* hover 蒙层提示 */}
        {!isBusy && !disabled && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 group-hover:opacity-100 transition-opacity">
            <Camera size={size * 0.3} />
          </div>
        )}

        {/* 加载态 */}
        {isBusy && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50">
            <Loader2 className="animate-spin text-white" size={size * 0.3} />
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={handleInputChange}
          disabled={disabled || isBusy}
        />
      </div>

      {/* 删除按钮 (有头像 + 注入了 onDelete 才显示) */}
      {showDelete && (
        <button
          type="button"
          onClick={handleDelete}
          className="inline-flex items-center gap-1 text-xs text-[var(--c-text-muted)] hover:text-[var(--c-danger)] transition-colors"
        >
          <Trash2 size={12} />
          删除头像
        </button>
      )}

      {/* 错误提示 */}
      {error && (
        <div className="text-xs text-[var(--c-danger)] max-w-[160px] text-center" role="alert">
          {error}
        </div>
      )}

      {/* 裁剪弹窗: 选图后先框选, 确认才上传 */}
      <AvatarCropper
        open={!!cropSrc}
        src={cropSrc}
        busy={busy === 'uploading'}
        onConfirm={handleCropConfirm}
        onCancel={closeCropper}
      />
    </div>
  );
};

export default AvatarUploader;
