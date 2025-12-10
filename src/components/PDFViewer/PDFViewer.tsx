import { useState, useEffect } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { cn } from "@/lib/utils";
import "./PDFViewer.css";
pdfjs.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.js`;

export interface PDFViewerProps {
  pdfUrl: string;
}
export const PDFViewer = () => {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1);

  // 从后端获取 PDF 二进制流
  useEffect(() => {
    const fetchPDF = async () => {
      try {
        const response = await fetch("/api/get-pdf", {
          method: "GET",
          headers: { "Content-Type": "application/pdf" },
        });
        const blob = await response.blob();
        // 将 Blob 转换为本地 URL
        const url = URL.createObjectURL(blob);
        setPdfUrl(url);
      } catch (error) {
        console.error("获取PDF失败:", error);
      }
    };
    fetchPDF();
  }, []);

  const onDocumentLoadSuccess = ({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
  };

  // 缩放控制
  const handleZoomIn = () => setScale((prev) => Math.min(prev + 0.2, 3));
  const handleZoomOut = () => setScale((prev) => Math.max(prev - 0.2, 0.5));

  if (!pdfUrl) return <div>加载中...</div>;

  return (
    <div className={cn("pdf-viewer")}>
      <div className={cn("pdf-viewer-button")}>
        <button onClick={handleZoomOut} disabled={scale <= 0.2}>
          缩小
        </button>
        <button onClick={handleZoomIn} disabled={scale >= 3}>
          放大
        </button>
      </div>
      <Document file={pdfUrl} onLoadSuccess={onDocumentLoadSuccess}>
        {Array.from(new Array(numPages), (_, i) => (
          <Page key={`page-${i + 1}`} pageNumber={i + 1} scale={scale} />
        ))}
      </Document>
    </div>
  );
};

export default PDFViewer;
