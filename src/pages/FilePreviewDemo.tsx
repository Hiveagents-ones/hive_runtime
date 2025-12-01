import { useState } from 'react';
import { FileText, Image, Code, Film, Music, FileSpreadsheet, File, ArrowLeft } from 'lucide-react';
import { FilePreviewDialog, type PreviewFile } from '@/components/FilePreviewDialog';
import './FilePreviewDemo.css';

// 本地测试文件 - 来自 public/test-files/
const DEMO_FILES: PreviewFile[] = [
  // ============ 图片 ============
  { name: '16pic_6851456_458ded3c.jpg', url: '/test-files/16pic_6851456_458ded3c.jpg', mimeType: 'image/jpeg' },
  { name: '20251125-162115.png', url: '/test-files/20251125-162115.png', mimeType: 'image/png' },
  { name: '20251128-152426.jpeg', url: '/test-files/20251128-152426.jpeg', mimeType: 'image/jpeg' },
  { name: 'Screenshot 2025-11-21 at 10.31.20 am.png', url: '/test-files/Screenshot 2025-11-21 at 10.31.20 am.png', mimeType: 'image/png' },
  { name: '2025111512428.gif', url: '/test-files/2025111512428.gif', mimeType: 'image/gif' },
  { name: '20251120204637.gif', url: '/test-files/20251120204637.gif', mimeType: 'image/gif' },
  { name: '20251120204914.gif', url: '/test-files/20251120204914.gif', mimeType: 'image/gif' },
  { name: '4cbe8d_f1ed2800a49649848102c68fc5a66e53mv2.webp', url: '/test-files/4cbe8d_f1ed2800a49649848102c68fc5a66e53mv2.webp', mimeType: 'image/webp' },
  { name: 'ims.webp', url: '/test-files/ims.webp', mimeType: 'image/webp' },
  { name: 'sample.bmp', url: '/test-files/sample.bmp', mimeType: 'image/bmp' },
  { name: 'sample.ico', url: '/test-files/sample.ico', mimeType: 'image/x-icon' },
  { name: 'sample.svg', url: '/test-files/sample.svg', mimeType: 'image/svg+xml' },
  { name: 'sample.tiff', url: '/test-files/sample.tiff', mimeType: 'image/tiff' },

  // ============ 视频 ============
  { name: '《Chiikawa》 第02集.mp4', url: '/test-files/《Chiikawa》 第02集 - 正在播放 - 日本动漫 - 樱花动漫.mp4', mimeType: 'video/mp4' },
  { name: '《Chiikawa第二季》第04集.mp4', url: '/test-files/《Chiikawa第二季》第04集在线观看_高清全集无修_NT动漫.mp4', mimeType: 'video/mp4' },
  { name: 'sample.3gp', url: '/test-files/sample.3gp', mimeType: 'video/3gpp' },
  { name: 'sample.avi', url: '/test-files/sample.avi', mimeType: 'video/x-msvideo' },
  { name: 'sample.flv', url: '/test-files/sample.flv', mimeType: 'video/x-flv' },
  { name: 'sample.m4v', url: '/test-files/sample.m4v', mimeType: 'video/x-m4v' },
  { name: 'sample.mkv', url: '/test-files/sample.mkv', mimeType: 'video/x-matroska' },
  { name: 'sample.mov', url: '/test-files/sample.mov', mimeType: 'video/quicktime' },
  { name: 'sample.webm', url: '/test-files/sample.webm', mimeType: 'video/webm' },
  { name: 'sample.wmv', url: '/test-files/sample.wmv', mimeType: 'video/x-ms-wmv' },
  { name: 'sample.ogg', url: '/test-files/sample.ogg', mimeType: 'video/ogg' },

  // ============ 音频 ============
  { name: 'sample.aac', url: '/test-files/sample.aac', mimeType: 'audio/aac' },
  { name: 'sample.aiff', url: '/test-files/sample.aiff', mimeType: 'audio/aiff' },
  { name: 'sample.flac', url: '/test-files/sample.flac', mimeType: 'audio/flac' },
  { name: 'sample.m4a', url: '/test-files/sample.m4a', mimeType: 'audio/mp4' },
  { name: 'sample.opus', url: '/test-files/sample.opus', mimeType: 'audio/opus' },
  { name: 'sample.wav', url: '/test-files/sample.wav', mimeType: 'audio/wav' },
  { name: 'sample.wma', url: '/test-files/sample.wma', mimeType: 'audio/x-ms-wma' },

  // ============ PDF 文档 ============
  { name: '1-s2.0-S2666920X24001589-main.pdf', url: '/test-files/1-s2.0-S2666920X24001589-main.pdf', mimeType: 'application/pdf' },
  { name: 'i-589.pdf', url: '/test-files/i-589.pdf', mimeType: 'application/pdf' },
  { name: 's41586-025-08866-7.pdf', url: '/test-files/s41586-025-08866-7.pdf', mimeType: 'application/pdf' },

  // ============ Office 文档 ============
  { name: '2020.03历史月考试卷.docx', url: '/test-files/2020.03历史月考试卷 .docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { name: 'sample.doc', url: '/test-files/sample.doc', mimeType: 'application/msword' },
  { name: 'sample.docx', url: '/test-files/sample.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { name: 'sample.xls', url: '/test-files/sample.xls', mimeType: 'application/vnd.ms-excel' },
  { name: 'sample.xlsx', url: '/test-files/sample.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  { name: 'Presentation1.pptx', url: '/test-files/Presentation1.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  { name: 'sample.pptx', url: '/test-files/sample.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  { name: 'sample.odt', url: '/test-files/sample.odt', mimeType: 'application/vnd.oasis.opendocument.text' },
  { name: 'sample.ods', url: '/test-files/sample.ods', mimeType: 'application/vnd.oasis.opendocument.spreadsheet' },
  { name: 'sample.odp', url: '/test-files/sample.odp', mimeType: 'application/vnd.oasis.opendocument.presentation' },

  // ============ 文本/数据文件 ============
  { name: 'sample.csv', url: '/test-files/sample.csv', mimeType: 'text/csv' },
  { name: 'sample.tsv', url: '/test-files/sample.tsv', mimeType: 'text/tab-separated-values' },
  { name: 'sample.html', url: '/test-files/sample.html', mimeType: 'text/html' },
  { name: 'sample.log', url: '/test-files/sample.log', mimeType: 'text/plain' },
  { name: '赎罪 Atonement.txt', url: '/test-files/赎罪 Atonement.txt', mimeType: 'text/plain' },

  // ============ Markdown ============
  { name: 'sample.md', url: '/test-files/sample.md', mimeType: 'text/markdown' },
  { name: 'sample.mdx', url: '/test-files/sample.mdx', mimeType: 'text/markdown' },
  { name: 'markdown_table_sample.md', url: '/test-files/markdown_table_sample.md', mimeType: 'text/markdown' },

  // ============ 代码文件 ============
  { name: 'sample.js', url: '/test-files/sample.js', mimeType: 'text/javascript' },
  { name: 'sample.jsx', url: '/test-files/sample.jsx', mimeType: 'text/javascript' },
  { name: 'sample.ts', url: '/test-files/sample.ts', mimeType: 'text/typescript' },
  { name: 'sample.css', url: '/test-files/sample.css', mimeType: 'text/css' },
  { name: 'sample.scss', url: '/test-files/sample.scss', mimeType: 'text/x-scss' },
  { name: 'sample.json', url: '/test-files/sample.json', mimeType: 'application/json' },
  { name: 'sample.yaml', url: '/test-files/sample.yaml', mimeType: 'text/yaml' },
  { name: 'sample.py', url: '/test-files/sample.py', mimeType: 'text/x-python' },
  { name: 'sample.java', url: '/test-files/sample.java', mimeType: 'text/x-java-source' },
  { name: 'sample.c', url: '/test-files/sample.c', mimeType: 'text/x-c' },
  { name: 'sample.cpp', url: '/test-files/sample.cpp', mimeType: 'text/x-c++' },
  { name: 'sample.go', url: '/test-files/sample.go', mimeType: 'text/x-go' },
  { name: 'sample.rs', url: '/test-files/sample.rs', mimeType: 'text/x-rust' },
  { name: 'sample.rb', url: '/test-files/sample.rb', mimeType: 'text/x-ruby' },
  { name: 'sample.php', url: '/test-files/sample.php', mimeType: 'text/x-php' },
  { name: 'sample.swift', url: '/test-files/sample.swift', mimeType: 'text/x-swift' },
  { name: 'sample.kt', url: '/test-files/sample.kt', mimeType: 'text/x-kotlin' },
  { name: 'sample.sh', url: '/test-files/sample.sh', mimeType: 'text/x-shellscript' },
  { name: 'sample.sql', url: '/test-files/sample.sql', mimeType: 'text/x-sql' },
  { name: 'sample.vue', url: '/test-files/sample.vue', mimeType: 'text/x-vue' },
  { name: 'sample.svelte', url: '/test-files/sample.svelte', mimeType: 'text/x-svelte' },

  // ============ 配置文件 ============
  { name: 'sample.ini', url: '/test-files/sample.ini', mimeType: 'text/plain' },
  { name: 'sample.cfg', url: '/test-files/sample.cfg', mimeType: 'text/plain' },
  { name: 'sample.conf', url: '/test-files/sample.conf', mimeType: 'text/plain' },
  { name: 'sample.env', url: '/test-files/sample.env', mimeType: 'text/plain' },
  { name: 'sample.gitignore', url: '/test-files/sample.gitignore', mimeType: 'text/plain' },
];

// 文件类型分组
const FILE_GROUPS = [
  {
    title: '图片',
    icon: Image,
    color: '#10B981',
    extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'ico', 'svg', 'tiff'],
  },
  {
    title: '视频',
    icon: Film,
    color: '#8B5CF6',
    extensions: ['mp4', '3gp', 'avi', 'flv', 'm4v', 'mkv', 'mov', 'webm', 'wmv', 'ogg'],
  },
  {
    title: '音频',
    icon: Music,
    color: '#F59E0B',
    extensions: ['aac', 'aiff', 'flac', 'm4a', 'mp3', 'opus', 'wav', 'wma'],
  },
  {
    title: 'PDF',
    icon: FileText,
    color: '#EF4444',
    extensions: ['pdf'],
  },
  {
    title: 'Office',
    icon: FileSpreadsheet,
    color: '#3B82F6',
    extensions: ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp'],
  },
  {
    title: '文本/数据',
    icon: FileText,
    color: '#6B7280',
    extensions: ['txt', 'csv', 'tsv', 'html', 'log'],
  },
  {
    title: 'Markdown',
    icon: FileText,
    color: '#14B8A6',
    extensions: ['md', 'mdx', 'markdown'],
  },
  {
    title: '代码',
    icon: Code,
    color: '#EC4899',
    extensions: ['js', 'jsx', 'ts', 'tsx', 'css', 'scss', 'json', 'yaml', 'yml', 'py', 'java', 'c', 'cpp', 'go', 'rs', 'rb', 'php', 'swift', 'kt', 'sh', 'sql', 'vue', 'svelte'],
  },
  {
    title: '配置',
    icon: File,
    color: '#78716C',
    extensions: ['ini', 'cfg', 'conf', 'env', 'gitignore'],
  },
];

function getFileExtension(filename: string): string {
  const parts = filename.split('.');
  return parts.length > 1 ? parts.pop()!.toLowerCase() : '';
}

function formatFileSize(bytes?: number): string {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let unitIndex = 0;
  let size = bytes;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

function getFileIcon(filename: string) {
  const ext = getFileExtension(filename);
  const imageExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'ico', 'svg', 'tiff'];
  const videoExts = ['mp4', '3gp', 'avi', 'flv', 'm4v', 'mkv', 'mov', 'webm', 'wmv', 'ogg'];
  const audioExts = ['aac', 'aiff', 'flac', 'm4a', 'mp3', 'opus', 'wav', 'wma'];
  const codeExts = ['js', 'jsx', 'ts', 'tsx', 'css', 'scss', 'json', 'yaml', 'yml', 'py', 'java', 'c', 'cpp', 'go', 'rs', 'rb', 'php', 'swift', 'kt', 'sh', 'sql', 'vue', 'svelte'];

  if (imageExts.includes(ext)) return Image;
  if (videoExts.includes(ext)) return Film;
  if (audioExts.includes(ext)) return Music;
  if (codeExts.includes(ext)) return Code;
  if (ext === 'pdf') return FileText;
  return File;
}

interface FilePreviewDemoProps {
  onBack?: () => void;
}

export function FilePreviewDemo({ onBack }: FilePreviewDemoProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [currentFile, setCurrentFile] = useState<PreviewFile | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [currentGroupFiles, setCurrentGroupFiles] = useState<PreviewFile[]>(DEMO_FILES);

  const handleFileClick = (file: PreviewFile, groupFiles: PreviewFile[]) => {
    const index = groupFiles.findIndex(f => f.name === file.name);
    setCurrentFile(file);
    setCurrentIndex(index);
    setCurrentGroupFiles(groupFiles);
    setPreviewOpen(true);
  };

  const handleIndexChange = (index: number) => {
    setCurrentIndex(index);
    setCurrentFile(currentGroupFiles[index]);
  };

  // 根据扩展名分组文件
  const getGroupFiles = (extensions: string[]) => {
    return DEMO_FILES.filter(f => extensions.includes(getFileExtension(f.name)));
  };

  return (
    <div className="file-preview-demo">
      {/* Header */}
      <header className="demo-header">
        {onBack && (
          <button className="demo-header__back" onClick={onBack}>
            <ArrowLeft size={20} />
            <span>返回</span>
          </button>
        )}
        <div className="demo-header__content">
          <h1 className="demo-header__title">FilePreviewDialog 演示</h1>
          <p className="demo-header__subtitle">
            点击文件卡片预览不同类型的文件 · 共 {DEMO_FILES.length} 个测试文件
          </p>
        </div>
      </header>

      {/* File Groups */}
      <main className="demo-content">
        {FILE_GROUPS.map((group) => {
          const groupFiles = getGroupFiles(group.extensions);
          if (groupFiles.length === 0) return null;

          return (
            <section key={group.title} className="file-group">
              <div className="file-group__header">
                <group.icon size={20} style={{ color: group.color }} />
                <h2 className="file-group__title">{group.title}</h2>
                <span className="file-group__count">{groupFiles.length} 个文件</span>
              </div>
              <div className="file-group__grid">
                {groupFiles.map((file) => {
                  const FileIcon = getFileIcon(file.name);
                  const ext = getFileExtension(file.name);
                  return (
                    <button
                      key={file.name}
                      className="file-card"
                      onClick={() => handleFileClick(file, groupFiles)}
                    >
                      <div className="file-card__icon" style={{ background: `${group.color}15`, color: group.color }}>
                        <FileIcon size={24} />
                      </div>
                      <div className="file-card__info">
                        <span className="file-card__name" title={file.name}>{file.name}</span>
                        <span className="file-card__ext">.{ext}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

        {/* All Files List */}
        <section className="file-group file-group--all">
          <div className="file-group__header">
            <File size={20} className="file-group__icon" />
            <h2 className="file-group__title">所有文件列表</h2>
            <span className="file-group__count">{DEMO_FILES.length} 个文件</span>
          </div>
          <div className="file-list">
            {DEMO_FILES.map((file) => {
              const FileIcon = getFileIcon(file.name);
              const ext = getFileExtension(file.name);
              return (
                <button
                  key={file.name}
                  className="file-list-item"
                  onClick={() => handleFileClick(file, DEMO_FILES)}
                >
                  <div className="file-list-item__icon">
                    <FileIcon size={20} />
                  </div>
                  <span className="file-list-item__name">{file.name}</span>
                  <span className="file-list-item__ext">.{ext}</span>
                  <span className="file-list-item__type">{file.mimeType}</span>
                </button>
              );
            })}
          </div>
        </section>
      </main>

      {/* Preview Dialog */}
      <FilePreviewDialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        file={currentFile}
        files={currentGroupFiles}
        currentIndex={currentIndex}
        onIndexChange={handleIndexChange}
        showDownload
        allowFullscreen
      />
    </div>
  );
}

export default FilePreviewDemo;
