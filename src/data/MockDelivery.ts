import type { fileGroupProps } from "@/type/delivery";

export const filesList: fileGroupProps[] = [
  {
    id: 1,
    type: "pdf",
    name: "Pdf Type",
    expanded: true,
    files: [
      {
        id: 1,
        name: "文件1-1",
      },
      {
        id: 2,
        name: "文件2-2",
      },
    ],
  },
  {
    id: 2,
    type: "excel",
    name: "Excel Type",
    expanded: true,
    files: [
      {
        id: 1,
        name: "文件1-1",
      },
      {
        id: 2,
        name: "文件2-2",
      },
    ],
  },
];
