import type {
  ProjectDemandItemProps,
  ProjectDemandTabItemProps,
} from "@/type/projectMonitoring";

export const projectDemandList: ProjectDemandItemProps[] = [
  {
    id: 1,
    title: "参照去年的团建方案制定今年的团建方案（需求）",
    showMore: false,
    list: ["方案结构与去年的团建方案保持一致", "包含完整的活动安排和执行细节"],
  },
  {
    id: 2,
    title: "将团建方案时间安排在10月底（需求）",
    showMore: false,
    list: ["明确具体的日期建议", "考虑十月底的天气因素和节假日情况"],
  },
];

export const projectDemandTabList: ProjectDemandTabItemProps[] = [
  {
    id: 1,
    label: "第一轮",
  },
  {
    id: 2,
    label: "第二轮",
  },

  {
    id: 3,
    label: "第三轮",
  },
  {
    id: 4,
    label: "第四轮",
  },
];
