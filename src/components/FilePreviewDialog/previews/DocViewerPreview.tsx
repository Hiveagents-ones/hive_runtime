import { useMemo } from 'react';
import DocViewer, { DocViewerRenderers } from '@cyntler/react-doc-viewer';
import '@cyntler/react-doc-viewer/dist/index.css';
import type { PreviewFile } from '../FilePreviewDialog';
import './PreviewStyles.css';

interface DocViewerPreviewProps {
  file: PreviewFile;
}

/**
 * 使用 @cyntler/react-doc-viewer 的文件预览器
 *
 * 支持的格式：
 * - 图片: BMP, GIF, JPG, JPEG, PNG, TIFF, WebP
 * - 文档: PDF, TXT, HTML, HTM, CSV, ODT
 * - MS Office (需要公网URL): DOC, DOCX, PPT, PPTX, XLS, XLSX
 * - 视频: MP4
 */
export function DocViewerPreview({ file }: DocViewerPreviewProps) {
  const documents = useMemo(() => [{
    uri: file.url,
    fileName: file.name,
    fileType: file.mimeType,
  }], [file.url, file.name, file.mimeType]);

  return (
    <div className="preview-docviewer">
      <DocViewer
        documents={documents}
        pluginRenderers={DocViewerRenderers}
        config={{
          header: {
            disableHeader: true,
            disableFileName: true,
          },
          pdfVerticalScrollByDefault: true,
        }}
        theme={{
          primary: '#14C9C9',
          secondary: '#FAFAFA',
          tertiary: '#F0F0F4',
          textPrimary: '#121520',
          textSecondary: '#676D8D',
          textTertiary: '#A4A8BE',
          disableThemeScrollbar: false,
        }}
        style={{
          width: '100%',
          height: '100%',
        }}
      />
    </div>
  );
}
