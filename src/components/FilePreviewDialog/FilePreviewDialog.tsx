import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Download, Maximize2, Minimize2, FileQuestion } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DocViewerPreview } from './previews/DocViewerPreview';
import { CodePreview } from './previews/CodePreview';
import './FilePreviewDialog.css';

export type FileType = 'docviewer' | 'code' | 'unsupported';

export interface PreviewFile {
  /** 文件URL或Base64 */
  url: string;
  /** 文件名 */
  name: string;
  /** 文件MIME类型 */
  mimeType?: string;
  /** 文件大小(字节) */
  size?: number;
}

export interface FilePreviewDialogProps {
  /** 是否显示弹窗 */
  open: boolean;
  /** 关闭回调 */
  onClose: () => void;
  /** 要预览的文件 */
  file: PreviewFile | null;
  /** 文件列表(用于多文件预览切换) */
  files?: PreviewFile[];
  /** 当前文件索引 */
  currentIndex?: number;
  /** 切换文件回调 */
  onIndexChange?: (index: number) => void;
  /** 是否显示下载按钮 */
  showDownload?: boolean;
  /** 下载回调 */
  onDownload?: (file: PreviewFile) => void;
  /** 自定义类名 */
  className?: string;
  /** 是否允许全屏 */
  allowFullscreen?: boolean;
}

/**
 * @cyntler/react-doc-viewer 支持的文件扩展名
 * - 图片: BMP, GIF, JPG, JPEG, PNG, TIFF, WebP
 * - 文档: PDF, TXT, HTML, HTM, CSV, ODT
 * - MS Office (需要公网URL): DOC, DOCX, PPT, PPTX, XLS, XLSX
 * - 视频: MP4
 */
const docViewerExtensions = new Set([
  'bmp', 'gif', 'jpg', 'jpeg', 'png', 'tiff', 'tif', 'webp',
  'pdf', 'txt', 'html', 'htm', 'csv', 'odt',
  'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx',
  'mp4',
]);

/**
 * react-syntax-highlighter 支持的代码文件扩展名
 */
const codeExtensions = new Set([
  // JavaScript/TypeScript
  'js', 'jsx', 'mjs', 'ts', 'tsx', 'mts',
  // Python
  'py', 'pyw', 'pyx',
  // Ruby
  'rb', 'rake', 'gemspec',
  // Java/JVM
  'java', 'kt', 'kts', 'scala', 'groovy', 'gradle',
  // C/C++
  'c', 'cpp', 'cc', 'cxx', 'h', 'hpp', 'hxx', 'hh',
  // C#/F#
  'cs', 'fs', 'fsx',
  // Go/Rust
  'go', 'rs',
  // Swift/Objective-C
  'swift', 'm', 'mm',
  // PHP/Lua/Perl/R
  'php', 'phtml', 'lua', 'pl', 'pm', 'r',
  // Dart/Elixir/Erlang
  'dart', 'ex', 'exs', 'erl',
  // Haskell/OCaml
  'hs', 'lhs', 'ml', 'mli',
  // Clojure/Lisp/Scheme
  'clj', 'cljs', 'cljc', 'edn', 'lisp', 'scm', 'rkt',
  // Web
  'css', 'scss', 'sass', 'less',
  // Data formats
  'xml', 'svg', 'json', 'json5', 'yaml', 'yml', 'toml',
  // Markdown
  'md', 'mdx', 'markdown',
  // SQL/GraphQL
  'sql', 'mysql', 'pgsql', 'graphql', 'gql',
  // Shell
  'sh', 'bash', 'zsh', 'fish', 'ps1', 'psm1', 'bat', 'cmd',
  // Docker/Config
  'dockerfile', 'nginx', 'apache', 'ini', 'cfg', 'conf', 'env',
  // Template
  'vue', 'svelte', 'ejs', 'pug', 'jade',
  // Other
  'asm', 's', 'diff', 'patch', 'makefile', 'mk', 'cmake',
  'tex', 'latex', 'proto', 'wasm', 'wat',
  // Config files without extension
  'gitignore', 'editorconfig', 'prettierrc', 'eslintrc',
]);

function getFileType(filename: string): FileType {
  const ext = filename.split('.').pop()?.toLowerCase() || '';

  if (docViewerExtensions.has(ext)) {
    return 'docviewer';
  }

  if (codeExtensions.has(ext)) {
    return 'code';
  }

  return 'unsupported';
}

function getFileExtension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() || '';
}

function formatFileSize(bytes?: number): string {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let unitIndex = 0;
  let size = bytes;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

export function FilePreviewDialog({
  open,
  onClose,
  file,
  files = [],
  currentIndex = 0,
  onIndexChange,
  showDownload = true,
  onDownload,
  className,
  allowFullscreen = true,
}: FilePreviewDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const fileType = file ? getFileType(file.name) : 'unsupported';
  const fileExtension = file ? getFileExtension(file.name) : '';

  // ESC键关闭
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!open) return;

      if (e.key === 'Escape') {
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      }

      // 左右箭头切换文件
      if (files.length > 1 && onIndexChange) {
        if (e.key === 'ArrowLeft') {
          onIndexChange((currentIndex - 1 + files.length) % files.length);
        } else if (e.key === 'ArrowRight') {
          onIndexChange((currentIndex + 1) % files.length);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isFullscreen, onClose, files.length, currentIndex, onIndexChange]);

  // 禁止背景滚动
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  const handleDownload = useCallback(() => {
    if (!file) return;

    if (onDownload) {
      onDownload(file);
    } else {
      const link = document.createElement('a');
      link.href = file.url;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }, [file, onDownload]);

  const handleFullscreen = useCallback(() => {
    if (!allowFullscreen) return;

    if (!isFullscreen) {
      dialogRef.current?.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  }, [allowFullscreen, isFullscreen]);

  // 监听全屏变化
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const renderPreview = () => {
    if (!file) return null;

    switch (fileType) {
      case 'docviewer':
        return <DocViewerPreview file={file} />;
      case 'code':
        return <CodePreview file={file} extension={fileExtension} />;
      default:
        // 不支持的文件类型 - 简单的内联提示
        return (
          <div className="preview-unsupported">
            <div className="preview-unsupported__card">
              <FileQuestion size={48} className="preview-unsupported__icon" />
              <h3 className="preview-unsupported__title">{file.name}</h3>
              <p className="preview-unsupported__message">
                此文件类型暂不支持在线预览
              </p>
              <a
                href={file.url}
                download={file.name}
                className="preview-unsupported__btn"
              >
                <Download size={18} />
                <span>下载文件</span>
              </a>
            </div>
          </div>
        );
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={dialogRef}
          className={cn('file-preview-dialog', isFullscreen && 'is-fullscreen', className)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {/* 遮罩层 */}
          <motion.div
            className="file-preview-dialog__overlay"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {/* 内容区域 */}
          <motion.div
            className="file-preview-dialog__container"
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            {/* 头部 */}
            <div className="file-preview-dialog__header">
              <div className="file-preview-dialog__file-info">
                <span className="file-preview-dialog__filename">{file?.name}</span>
                {file?.size && (
                  <span className="file-preview-dialog__filesize">
                    {formatFileSize(file.size)}
                  </span>
                )}
              </div>

              <div className="file-preview-dialog__actions">
                {/* 全屏按钮 */}
                {allowFullscreen && (
                  <button
                    className="file-preview-dialog__action-btn"
                    onClick={handleFullscreen}
                    title={isFullscreen ? '退出全屏' : '全屏'}
                  >
                    {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                  </button>
                )}

                {/* 下载按钮 */}
                {showDownload && (
                  <button
                    className="file-preview-dialog__action-btn"
                    onClick={handleDownload}
                    title="下载"
                  >
                    <Download size={18} />
                  </button>
                )}

                {/* 关闭按钮 */}
                <button
                  className="file-preview-dialog__action-btn file-preview-dialog__close-btn"
                  onClick={onClose}
                  title="关闭"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* 预览内容 */}
            <div className="file-preview-dialog__content">
              {renderPreview()}
            </div>

            {/* 多文件导航 */}
            {files.length > 1 && (
              <div className="file-preview-dialog__navigation">
                <button
                  className="file-preview-dialog__nav-btn"
                  onClick={() => onIndexChange?.((currentIndex - 1 + files.length) % files.length)}
                >
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
                <span className="file-preview-dialog__nav-indicator">
                  {currentIndex + 1} / {files.length}
                </span>
                <button
                  className="file-preview-dialog__nav-btn"
                  onClick={() => onIndexChange?.((currentIndex + 1) % files.length)}
                >
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default FilePreviewDialog;
