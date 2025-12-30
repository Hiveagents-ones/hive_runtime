import { useState, useRef, useEffect, useCallback } from "react";
import React from "react";
import {
  ArrowLeftOutlined,
  SwapOutlined,
  CheckCircleOutlined,
} from "@ant-design/icons";
import { Space, Table, Typography, Popover, Button, Spin, Image } from "antd";
import type { TableColumnsType } from "antd";
import { Avatar } from "../Avatar";
import { useNavigate, useLocation } from "react-router-dom";
import { projectApi, agentApi } from "@/api";
import type { TeamMember, AgentListItem } from "@/api";
import "./StartProject.css";
const { Text } = Typography;

export interface ExpandedDataType {
  key: React.Key;
  date: string;
  platform: string;
  name: string;
  upgradeNum: string;
  duty: string;
}
export interface Message {
  id: string;
  type: "user" | "assistant";
  content: string;
}
export interface DataType {
  key: React.Key;
  name: string;
  platform: string;
  duty: string;
  date: string;
  upgradeNum: string;
  costPerMin: string;
}
export interface Requirement {
  id: string;
  content: string;
  type: "需求" | "交付标准";
  deliveryStandards?: string[];
}

export interface StartProjectProps {
  messages: Message[];
  requirements: Requirement[];
  className?: string;
  ProgressBarFun: () => void;
}

/**
 * StartProject - 团队组建页面
 */
export function StartProject({
  // messages,
  // requirements,
  className: _className,
  ProgressBarFun,
}: StartProjectProps) {
  const [expandedRequirements, setExpandedRequirements] = useState<Set<string>>(
    new Set()
  );
  const navigate = useNavigate();
  const location = useLocation();

  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };

  // API 数据状态
  const [parentData, setParentData] = useState<DataType[]>([]); //一级表格数据源
  const [expandedRowKeys, setExpandedRowKeys] = useState<string[]>([]);
  const [alternativeAgents, setAlternativeAgents] = useState<
    ExpandedDataType[]
  >([]);
  const [loading, setLoading] = useState(true);

  const [, setMessagesAtBottom] = useState(true);
  const [, setMessagesAtTop] = useState(true);
  const [, setRequirementsAtBottom] = useState(true);
  const [, setRequirementsAtTop] = useState(true);

  // 加载团队成员数据
  useEffect(() => {
    async function fetchTeamData() {
      try {
        setLoading(true);
        const [teamMembers, allAgents] = await Promise.all([
          projectApi.getProjectTeam(3), // 默认项目 ID
          agentApi.getAgents(),
        ]);

        // 转换团队成员为表格数据
        const teamData: DataType[] = teamMembers.map(
          (member: TeamMember, index: number) => ({
            key: index,
            id: member.id,
            name: member.agent.name,
            platform: member.agent.avatar,
            duty: member.agent.duty,
            upgradeNum:
              member.agent.description ||
              `${member.agent.name} - 专业的${member.agent.duty}`,
            date: member.cost,
          })
        ) as unknown as DataType[];
        // 转换所有 Agent 为可替换选项
        const agentOptions: ExpandedDataType[] = allAgents.map(
          (agent: AgentListItem, index: number) => ({
            key: index,
            id: agent.id,
            date: agent.costPerMin,
            platform: agent.avatar,
            name: agent.name,
            duty: agent.duty,
            upgradeNum: agent.description || `${agent.name} - ${agent.duty}`,
          })
        ) as unknown as ExpandedDataType[];
        setParentData(teamData);
        setAlternativeAgents(agentOptions);
      } catch (err) {
        console.error("Failed to fetch team data:", err);
      } finally {
        setLoading(false);
      }
    }

    fetchTeamData();
  }, []);
  const [selectRowKey, setSelectRowKey] = useState<React.Key>("");
  const [handleRowMouseLeave, setHandleRowMouseLeave] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const requirementsRef = useRef<HTMLDivElement>(null);
  const title = <div className="title-div">3号智能体能做些什么？</div>;
  const getContent = (param: string) => {
    return (
      <div style={{ height: "380px" }}>
        <p className="title-param">{param}</p>
        <div>
          <p className="title-review">预览:</p>
          <div style={{ textAlign: "center" }}>
            <Image
              preview={true}
              width={344}
              height={221}
              src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png"
            />
            <p className="Image-review">查看更多 →</p>
            {/* <PDFViewer /> */}
          </div>
        </div>
      </div>
    );
  };
  // 二级表格点击事件：替换对应父行数据
  const handleChildRowClick = (
    childRecord: ExpandedDataType,
    parentKey: any
  ) => {
    setParentData((prev) =>
      prev.map((item) =>
        item.key === parentKey
          ? {
              ...item,
              date: childRecord.date,
              platform: childRecord.platform,
              name: childRecord.name,
              duty: childRecord.duty,
              upgradeNum: childRecord.upgradeNum,
            }
          : item
      )
    );
  };

  // 鼠标移入到二级表格显示右边的对勾按钮
  const handSeleKey = (key: any) => {
    setSelectRowKey(key);
    setHandleRowMouseLeave(true);
  };
  const menuFun = () => {
    navigate("/", {
      state: { messages, requirements },
    });
  };
  const onExpandun = (record: { key: any }) => {
    setExpandedRowKeys((prev) => (prev[0] === record.key ? [] : [record.key]));
  };

  const checkScrollPosition = useCallback(
    (
      element: HTMLElement | null,
      setAtBottom: (value: boolean) => void,
      setAtTop: (value: boolean) => void
    ) => {
      if (!element) return;
      const { scrollTop, scrollHeight, clientHeight } = element;
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 10;
      const isAtTop = scrollTop < 10;
      setAtBottom(isAtBottom);
      setAtTop(isAtTop);
    },
    []
  );

  useEffect(() => {
    const messagesEl = messagesRef.current;
    const requirementsEl = requirementsRef.current;

    const handleMessagesScroll = () =>
      checkScrollPosition(messagesEl, setMessagesAtBottom, setMessagesAtTop);
    const handleRequirementsScroll = () =>
      checkScrollPosition(
        requirementsEl,
        setRequirementsAtBottom,
        setRequirementsAtTop
      );

    // Initial check
    handleMessagesScroll();
    handleRequirementsScroll();

    messagesEl?.addEventListener("scroll", handleMessagesScroll);
    requirementsEl?.addEventListener("scroll", handleRequirementsScroll);

    return () => {
      messagesEl?.removeEventListener("scroll", handleMessagesScroll);
      requirementsEl?.removeEventListener("scroll", handleRequirementsScroll);
    };
  }, [checkScrollPosition, messages, requirements]);

  // Toggle requirement expansion
  void expandedRequirements;
  void setExpandedRequirements;

  const expandedRowRender = () => {
    return null
    // 使用 API 加载的可替换 Agent 数据
  };

  const parentColumns: TableColumnsType<DataType> = [
    {
      title: `智能体(${parentData.length})`,
      width: 120,
      dataIndex: ["costPerMin", "platform"],
      key: "platform",
      render: (_text, record) => (
        <Space align="center">
          <Avatar src={record?.platform} alt={record?.name} />
          <Text
            type="secondary"
            style={{
              color: "var(--color-brand-primary-dark)",
              fontSize: "17px",
              opacity: "0.4",
            }}
          >
             ¥{Math.floor(Number(record.date) || 0)}/分钟
          </Text>
        </Space>
      ),
    },
    {
      title: "名称",
      width: 100,
      dataIndex: "name",
      key: "name",
      render: (record) => {
        return (
          <div style={{ fontWeight: "bold", fontSize: "22px" }}>{record}</div>
        );
      },
    },
    {
      title: "岗位",
      width: 100,
      dataIndex: "duty",
      key: "duty",
      render: (record) => {
        return <div style={{ fontSize: "22px" }}>{record}</div>;
      },
    },
    {
      title: "详细",
      width: 180,
      dataIndex: "upgradeNum",
      key: "upgradeNum",
      render: (text, record) => (
        <div>
          <span style={{ textAlign: "center", fontSize: "22px" }}>
            {record?.upgradeNum}
          </span>
          <div style={{ textAlign: "right" }}>
            <Popover
              placement="leftTop"
              title={<div style={{ marginLeft: "20px" }}>{title}</div>}
              content={getContent(text)}
              overlayInnerStyle={{
                padding: "20px 0 0 0",
                backgroundColor: "var(--color-bg-card)",
              }}
              trigger="click"
              styles={{
                root: {
                  width: "550px",
                  padding: "0",
                },
              }}
            >
              <span className="custom-Popover-span">... 更多</span>
            </Popover>
          </div>
        </div>
      ),
    },
    Table.EXPAND_COLUMN,
  ];

  // 显示加载状态
  if (loading) {
    return (
      <div
        className="StartProject-layout"
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "400px",
        }}
      >
        <Spin size="large" />
      </div>
    );
  }
  const childColumns: TableColumnsType<ExpandedDataType> = [
    {
      title: "",
      width: 80,
      dataIndex: ["date", "platform"],
      key: "platform",
      render: (_text, record) => (
        <Space align="center">
          <Avatar src={record.platform} alt={record.name} />
          <Text
            type="secondary"
            style={{
              color: "var(--color-brand-primary-dark)",
              fontSize: "17px",
              opacity: "0.4",
            }}
          >
            ¥{Math.floor(Number(record.date) || 0)}/分钟
          </Text>
        </Space>
      ),
    },
    {
      title: "",
      width: 80,
      dataIndex: "name",
      key: "name",
      render: (record) => {
        return (
          <div style={{ fontWeight: "bold", fontSize: "22px" }}>{record}</div>
        );
      },
    },
    {
      title: "",
      width: 120,
      dataIndex: "upgradeNum",
      key: "upgradeNum",
      render: (text, record) => (
        <div>
          <span style={{ fontSize: "22px" }}>{record.upgradeNum}</span>
          <div style={{ textAlign: "right" }}>
            <Popover
              placement="leftTop"
              title={<div style={{ marginLeft: "20px" }}>{title}</div>}
              content={getContent(text)}
              overlayInnerStyle={{
                padding: "20px 0 0 0",
                backgroundColor: "var(--color-bg-card)",
              }}
              trigger="click"
              styles={{
                root: {
                  width: "550px",
                },
              }}
            >
              <span className="custom-Popover-span">... 更多</span>
            </Popover>
          </div>
        </div>
      ),
    },
    Table.EXPAND_COLUMN,
  ];
  return (
    <div className="StartProject-layout">
      <div className="StartProject-layout__chat">
        <h2 className="StartProject-layout__chat-title">
          <ArrowLeftOutlined
            style={{ fontSize: "20px", marginRight: "10px" }}
            onClick={menuFun}
          />
          <span style={{ fontSize: "20px" }}>回到需求页面</span>
        </h2>
        <h2>
          <span className="StartProject-layout__Project">项目</span>
          <span className="StartProject-layout__Project_title2">团队组建</span>
        </h2>
        <Table
          columns={parentColumns}
          className="parent-table"
          style={{ maxHeight: "800px", overflow: "auto" }}
          expandedRowKeys={expandedRowKeys}
          pagination={false}
          expandedRowRender={(parentRecord) => (
            <Table
              dataSource={alternativeAgents}
              className="custom-table"
              columns={childColumns}
              showHeader={false}
              pagination={false}
              // 子行点击事件：传递父行 key 用于匹配替换
              onRow={(record) => {
                return {
                  onMouseEnter: () => handSeleKey(record.key),
                  onMouseLeave: () => setHandleRowMouseLeave(false),
                  // 鼠标移入行
                };
              }}
              
              
              expandable={{
                expandedRowRender,
                expandIcon: ({ record }) =>
                  handleRowMouseLeave && selectRowKey === record.key ? (
                    <Button
                      style={{ border: "none", backgroundColor: "transparent" }}
                      onClick={() =>
                        handleChildRowClick(record, parentRecord.key)
                      }
                    >
                      <CheckCircleOutlined className="custom-table-icon" />
                    </Button>
                  ) : (
                    ""
                  ),
              }}
            />
          )}
          expandable={{
            expandIcon: ({ record }) => (
              <SwapOutlined
                style={{ fontSize: "28px" }}
                onClick={() => onExpandun(record)}
              />
            ),
          }}
          dataSource={parentData}
        />
      </div>
      <div style={{ textAlign: "center", marginTop: "30px" }}>
        <div>
          {" "}
          <Button
            className="StartProject-layout-Button"
            onClick={() => ProgressBarFun()}
          >
            开始
          </Button>{" "}
          <span className="StartProject-layout-Button-span">≈$50/一轮</span>
        </div>
        <div>
          <span className="StartProject-layout-span">
            在工作过程中，我们可能会添加或归档一些代理，以减少token数量并获得更好的结果。
          </span>
        </div>
      </div>
    </div>
  );
}

export default StartProject;
