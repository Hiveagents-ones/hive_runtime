import type { TreeDataNode } from "antd";
import type { DocItemProps, TabItemProps } from "../type/work";
export const treeData: TreeDataNode[] = [
  {
    title: "parent 0",
    key: "0-0",
    children: [
      { title: "leaf 0-0", key: "0-0-0", isLeaf: true },
      { title: "leaf 0-1", key: "0-0-1", isLeaf: true },
    ],
  },
  {
    title: "parent 1",
    key: "0-1",
    children: [
      { title: "leaf 1-0", key: "0-1-0", isLeaf: true },
      { title: "leaf 1-1", key: "0-1-1", isLeaf: true },
    ],
  },
];

export const docItemList: DocItemProps[] = [
  {
    id: 1,
    name: "项目需求文档.pdf",
    introduction:
      "此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。此处应有对于照片的简介。",
    imgSrc:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
  },
  {
    id: 2,
    name: "UI设计稿.sketch",
    introduction:
      "UI设计稿，包含所有页面的设计元素和交互说明。UI设计稿，包含所有页面的设计元素和交互说明。",
    imgSrc:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
  },
  {
    id: 3,
    name: "技术架构图.png",
    introduction:
      "系统技术架构图，展示了前后端分离架构和微服务设计。系统技术架构图，展示了前后端分离架构和微服务设计。",
    imgSrc:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
  },
  {
    id: 4,
    name: "用户使用手册.docx",
    introduction:
      "详细的产品使用手册，包含操作步骤和注意事项。详细的产品使用手册，包含操作步骤和注意事项。",
    imgSrc:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
  },
  {
    id: 5,
    name: "数据库设计.sql",
    introduction:
      "数据库表结构设计和关系图，包含所有数据表的定义。数据库表结构设计和关系图，包含所有数据表的定义。",
    imgSrc:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
  },
  {
    id: 6,
    name: "API接口文档.json",
    introduction:
      "RESTful API接口文档，包含所有端点的详细说明和参数。RESTful API接口文档，包含所有端点的详细说明和参数。",
    imgSrc:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
  },
  {
    id: 7,
    name: "项目演示视频.mp4",
    introduction:
      "产品功能演示视频，展示主要功能和用户交互流程。产品功能演示视频，展示主要功能和用户交互流程。",
    imgSrc:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
  },
  {
    id: 8,
    name: "测试报告.xlsx",
    introduction:
      "系统测试报告，包含功能测试、性能测试和安全测试结果。系统测试报告，包含功能测试、性能测试和安全测试结果。",
    imgSrc:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
  },
];

/*
---------------------------------
  WorkPreview 预览页面样式
---------------------------------
*/
export const tabData: TabItemProps[] = [
  {
    id: 1,
    label: "项目总策划",
    avatar:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
    status: 0,
  },
  {
    id: 2,
    label: "资源采购负责人",
    avatar:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
    status: 1,
  },
  {
    id: 3,
    label: "主持",
    avatar:
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
    status: 3,
  },
];
