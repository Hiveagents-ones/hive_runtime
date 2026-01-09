// 文件类型分组显示
export interface fileGroupProps {
  id: number;
  type: "pdf" | "excel" | "other";
  name: string;
  expanded: boolean;
  files: { id: number; name: string }[];
}
