import { useState, useRef, useEffect, useCallback } from "react";
import React from "react";
import {
  ArrowLeftOutlined,
  SwapOutlined,
  CheckCircleOutlined,
  DownOutlined,
} from "@ant-design/icons";
import {
  Space,
  Table,
  Typography,
  Popover,
  Button,
  Spin,
  Image,
  message,
  Tooltip,
} from "antd";
import type { TableColumnsType } from "antd";
import { Avatar } from "../Avatar";
import { useNavigate, useLocation } from "react-router-dom";
import { projectApi, agentApi } from "@/api";
import { normalizeAvatarUrl } from "@/lib/utils";
import type { RoleSuggestion, RankedAgent, MetasoAgentSpec } from "@/api";
import metasoIcon from "../../assets/metaso-icon.png";
import "./StartProject.css";
const { Text } = Typography;

export interface ExpandedDataType {
  key: React.Key;
  agentId: string | number;
  isMetaso: boolean;
  name: string;
  avatar: string;
  duty: string;
  detail: string;
  costPerMin: number;
  totalScore: number;
  metasoSpec?: MetasoAgentSpec; // 如果是秘塔 Agent，保存原始规格
}

export interface Message {
  id: string;
  type: "user" | "assistant";
  content: string;
}

export interface DataType {
  key: React.Key;
  role: string;
  agentId: string | number;
  isMetaso: boolean;
  name: string;
  avatar: string;
  duty: string;
  detail: string;
  costPerMin: number;
  totalScore: number;
  metasoSpec?: MetasoAgentSpec; // 如果是秘塔 Agent，保存原始规格
  roleSuggestion: RoleSuggestion; // 保存完整的岗位推荐数据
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
  roleSuggestions: RoleSuggestion[];
  projectId: number;
  className?: string;
  ProgressBarFun: () => void;
}

// 默认头像列表
const DEFAULT_AVATARS = [
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_1.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_2.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_3.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_4.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_5.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_7.png",
];

const getDefaultAvatar = (index: number): string => {
  return DEFAULT_AVATARS[index % DEFAULT_AVATARS.length];
};

/**
 * StartProject - 团队组建页面（展示团队配置，支持替换 Agent）
 */
export function StartProject({
  messages,
  requirements,
  roleSuggestions,
  projectId,
  className: _className,
  ProgressBarFun,
}: StartProjectProps) {
  const [expandedRequirements, setExpandedRequirements] = useState<Set<string>>(
    new Set()
  );
  const navigate = useNavigate();
  const location = useLocation();

  // 从 props 获取数据，备用从 location.state 获取
  const { messages: stateMessages = [], requirements: stateRequirements = [] } =
    (location.state || {}) as {
      messages?: Message[];
      requirements?: Requirement[];
    };
  const effectiveMessages = messages.length > 0 ? messages : stateMessages;
  const effectiveRequirements =
    requirements.length > 0 ? requirements : stateRequirements;

  // API 数据状态
  const [parentData, setParentData] = useState<DataType[]>([]); //一级表格数据源
  const [expandedRowKeys, setExpandedRowKeys] = useState<string[]>([]);
  // 每个岗位的候选 Agent 列表（按 role 索引）
  const [candidatesMap, setCandidatesMap] = useState<
    Record<
      string,
      {
        candidates: ExpandedDataType[];
        hasMore: boolean;
        thresholdReached: boolean;
        offset: number;
        loading: boolean;
      }
    >
  >({});
  const [loading, setLoading] = useState(true);

  const [, setMessagesAtBottom] = useState(true);
  const [, setMessagesAtTop] = useState(true);
  const [, setRequirementsAtBottom] = useState(true);
  const [, setRequirementsAtTop] = useState(true);

  // 从 roleSuggestions 初始化表格数据
  useEffect(() => {
    if (roleSuggestions.length === 0) {
      setLoading(false);
      return;
    }

    // 转换 roleSuggestions 为表格数据
    const teamData: DataType[] = roleSuggestions.map(
      (suggestion: RoleSuggestion, index: number) => {
        const defaultIsMetaso = suggestion.defaultIsMetaso;
        const metasoAgent = suggestion.metasoAgent;
        const libraryAgent = suggestion.libraryAgent;

        if (defaultIsMetaso || !libraryAgent) {
          // 使用秘塔 Agent 作为默认
          return {
            key: `role-${index}`,
            role: suggestion.role,
            agentId: metasoAgent.agentId,
            isMetaso: true,
            name: metasoAgent.name,
            avatar: getDefaultAvatar(index),
            duty: suggestion.role,
            detail: metasoAgent.description,
            costPerMin: 0.5, // 秘塔 Agent 默认费用
            totalScore: metasoAgent.estimatedScore,
            metasoSpec: metasoAgent,
            roleSuggestion: suggestion,
          };
        } else {
          // 使用库中 Agent 作为默认
          return {
            key: `role-${index}`,
            role: suggestion.role,
            agentId: libraryAgent.agentId,
            isMetaso: false,
            name: libraryAgent.name,
            avatar: libraryAgent.avatar || getDefaultAvatar(index),
            duty: libraryAgent.duty || suggestion.role,
            detail: libraryAgent.detail || "",
            costPerMin: libraryAgent.costPerMin || 0,
            totalScore: libraryAgent.score,
            roleSuggestion: suggestion,
          };
        }
      }
    );

    setParentData(teamData);
    setLoading(false);
  }, [roleSuggestions]);

  // 加载某个岗位的候选 Agent 列表
  const loadCandidates = useCallback(
    async (
      role: string,
      roleSuggestion: RoleSuggestion,
      offset: number = 0
    ) => {
      const key = role;

      // 设置加载状态
      setCandidatesMap((prev) => ({
        ...prev,
        [key]: {
          ...(prev[key] || {
            candidates: [],
            hasMore: true,
            thresholdReached: false,
            offset: 0,
          }),
          loading: true,
        },
      }));

      try {
        const response = await projectApi.rankAgents(projectId, {
          role,
          skills: roleSuggestion.metasoAgent.skills,
          domains: roleSuggestion.metasoAgent.domains,
          metasoSpec: roleSuggestion.metasoAgent,
          offset,
          limit: 3,
        });

        const newCandidates: ExpandedDataType[] = response.candidates.map(
          (agent: RankedAgent, idx: number) => ({
            key: `${key}-${offset + idx}`,
            agentId: agent.agentId,
            isMetaso: agent.isMetaso,
            name: agent.name,
            avatar: agent.avatar || getDefaultAvatar(offset + idx),
            duty: agent.duty,
            detail: agent.detail,
            costPerMin: agent.costPerMin,
            totalScore: agent.totalScore,
            metasoSpec: agent.isMetaso ? roleSuggestion.metasoAgent : undefined,
          })
        );

        setCandidatesMap((prev) => {
          const existing = prev[key]?.candidates || [];
          return {
            ...prev,
            [key]: {
              candidates:
                offset === 0 ? newCandidates : [...existing, ...newCandidates],
              hasMore: response.hasMore,
              thresholdReached: response.thresholdReached,
              offset: offset + newCandidates.length,
              loading: false,
            },
          };
        });
      } catch (err) {
        console.error("Failed to load candidates:", err);
        message.error("加载候选 Agent 失败");
        setCandidatesMap((prev) => ({
          ...prev,
          [key]: {
            ...(prev[key] || {
              candidates: [],
              hasMore: false,
              thresholdReached: true,
              offset: 0,
            }),
            loading: false,
          },
        }));
      }
    },
    [projectId]
  );
  const [selectRowKey, setSelectRowKey] = useState<React.Key>("");
  const [handleRowMouseLeave, setHandleRowMouseLeave] = useState(false);
  const [creatingMetasoAgent, setCreatingMetasoAgent] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const requirementsRef = useRef<HTMLDivElement>(null);
  const title = <div className="title-div">智能体能做些什么？</div>;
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
          </div>
        </div>
      </div>
    );
  };

  // 二级表格点击事件：替换对应父行 Agent
  const handleChildRowClick = async (
    childRecord: ExpandedDataType,
    parentRecord: DataType
  ) => {
    // 如果选择的是秘塔 Agent 且需要创建
    if (childRecord.isMetaso && childRecord.metasoSpec) {
      try {
        setCreatingMetasoAgent(true);
        // 调用 API 创建真实的 Agent
        const newAgent = await agentApi.createMetasoAgent({
          spec: childRecord.metasoSpec,
          projectId,
        });

        // 更新父行数据为新创建的 Agent
        setParentData((prev) =>
          prev.map((item) =>
            item.key === parentRecord.key
              ? {
                  ...item,
                  agentId: newAgent.id,
                  isMetaso: true, // 保留标记
                  name: newAgent.name,
                  avatar: newAgent.avatar || item.avatar,
                  duty: newAgent.duty,
                  detail: newAgent.detail,
                  costPerMin: newAgent.costPerMin,
                }
              : item
          )
        );
        message.success(`已创建并选择 Agent: ${newAgent.name}`);
      } catch (err) {
        console.error("Failed to create Metaso agent:", err);
        message.error("创建秘塔 Agent 失败");
      } finally {
        setCreatingMetasoAgent(false);
      }
    } else {
      // 直接替换为库中 Agent
      setParentData((prev) =>
        prev.map((item) =>
          item.key === parentRecord.key
            ? {
                ...item,
                agentId: childRecord.agentId,
                isMetaso: childRecord.isMetaso,
                name: childRecord.name,
                avatar: childRecord.avatar,
                duty: childRecord.duty,
                detail: childRecord.detail,
                costPerMin: childRecord.costPerMin,
                totalScore: childRecord.totalScore,
                metasoSpec: childRecord.metasoSpec,
              }
            : item
        )
      );
    }

    // 收起展开行
    setExpandedRowKeys([]);
  };

  // 鼠标移入到二级表格显示右边的对勾按钮
  const handSeleKey = (key: any) => {
    setSelectRowKey(key);
    setHandleRowMouseLeave(true);
  };

  const menuFun = () => {
    navigate("/", {
      state: {
        messages: effectiveMessages,
        requirements: effectiveRequirements,
      },
    });
  };

  // 展开/收起行，并在展开时加载候选 Agent
  const onExpandun = (record: DataType) => {
    const isExpanding = expandedRowKeys[0] !== record.key;
    setExpandedRowKeys(isExpanding ? [record.key as string] : []);

    // 如果是展开且尚未加载候选
    if (isExpanding && !candidatesMap[record.role]) {
      loadCandidates(record.role, record.roleSuggestion, 0);
    }
  };

  // 加载更多候选 Agent
  const handleLoadMore = (record: DataType) => {
    const roleData = candidatesMap[record.role];
    if (roleData && !roleData.loading && roleData.hasMore) {
      loadCandidates(record.role, record.roleSuggestion, roleData.offset);
    }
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
    return null;
    // 使用 API 加载的可替换 Agent 数据
  };

  const parentColumns: TableColumnsType<DataType> = [
    {
      title: `智能体(${parentData.length})`,
      width: 120,
      dataIndex: "avatar",
      key: "avatar",
      render: (_text, record) => (
        <Space align="center">
          <div style={{ position: "relative", display: "inline-block" }}>
            <Avatar src={normalizeAvatarUrl(record.avatar)} alt={record.name} />
            {record.isMetaso && (
              <img
                src={metasoIcon}
                alt="秘塔"
                style={{
                  position: "absolute",
                  bottom: 0,
                  right: 0,
                  width: "16px",
                  height: "16px",
                  borderRadius: "50%",
                  backgroundColor: "#fff",
                  boxShadow: "0 0 2px rgba(0,0,0,0.2)",
                }}
              />
            )}
          </div>
          <Text
            type="secondary"
            style={{
              color: "var(--color-brand-primary-dark)",
              fontSize: "17px",
              opacity: "0.4",
            }}
          >
            ¥{Math.floor(record.costPerMin || 0)}/分钟
          </Text>
        </Space>
      ),
    },
    {
      title: "名称",
      width: 100,
      dataIndex: "name",
      key: "name",
      render: (name) => (
        <div style={{ fontWeight: "bold", fontSize: "22px" }}>{name}</div>
      ),
    },
    {
      title: "岗位",
      width: 100,
      dataIndex: "role",
      key: "role",
      render: (role) => {
        return <div style={{ fontSize: "22px" }}>{role}</div>;
      },
    },
    {
      title: "详细",
      width: 180,
      dataIndex: "detail",
      key: "detail",
      render: (detail, _record) => (
        <div>
          <span style={{ textAlign: "center", fontSize: "22px" }}>
            {detail}
          </span>
          <div style={{ textAlign: "right" }}>
            <Popover
              placement="leftTop"
              title={<div style={{ marginLeft: "20px" }}>{title}</div>}
              content={getContent(detail)}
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
      dataIndex: "avatar",
      key: "avatar",
      render: (_text, record) => (
        <Space align="center">
          <div style={{ position: "relative", display: "inline-block" }}>
            <Avatar src={normalizeAvatarUrl(record.avatar)} alt={record.name} />
            {record.isMetaso && (
              <img
                src={metasoIcon}
                alt="秘塔"
                style={{
                  position: "absolute",
                  bottom: 0,
                  right: 0,
                  width: "16px",
                  height: "16px",
                  borderRadius: "50%",
                  backgroundColor: "#fff",
                  boxShadow: "0 0 2px rgba(0,0,0,0.2)",
                }}
              />
            )}
          </div>
          <Text
            type="secondary"
            style={{
              color: "var(--color-brand-primary-dark)",
              fontSize: "17px",
              opacity: "0.4",
            }}
          >
            ¥{Math.floor(record.costPerMin || 0)}/分钟
          </Text>
        </Space>
      ),
    },
    {
      title: "",
      width: 80,
      dataIndex: "name",
      key: "name",
      render: (name) => (
        <div style={{ fontWeight: "bold", fontSize: "22px" }}>{name}</div>
      ),
    },
    {
      title: "",
      width: 120,
      dataIndex: "detail",
      key: "detail",
      render: (detail, _record) => (
        <div>
          <span style={{ fontSize: "22px" }}>{detail}</span>
          <div style={{ textAlign: "right" }}>
            <Popover
              placement="leftTop"
              title={<div style={{ marginLeft: "20px" }}>{title}</div>}
              content={getContent(detail)}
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
          expandedRowRender={(parentRecord: DataType) => {
            const roleData = candidatesMap[parentRecord.role];
            const candidates = roleData?.candidates || [];
            const isLoadingCandidates = roleData?.loading || false;
            const hasMore = roleData?.hasMore ?? true;
            const thresholdReached = roleData?.thresholdReached || false;

            return (
              <div>
                {isLoadingCandidates && candidates.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "20px" }}>
                    <Spin size="small" />
                    <span style={{ marginLeft: "8px" }}>加载候选 Agent...</span>
                  </div>
                ) : (
                  <>
                    <Table
                      dataSource={candidates}
                      className="custom-table"
                      columns={childColumns}
                      showHeader={false}
                      pagination={false}
                      onRow={(record) => ({
                        onMouseEnter: () => handSeleKey(record.key),
                        onMouseLeave: () => setHandleRowMouseLeave(false),
                      })}
                      expandable={{
                        expandedRowRender,
                        expandIcon: ({ record }) =>
                          handleRowMouseLeave && selectRowKey === record.key ? (
                            <Button
                              style={{
                                border: "none",
                                backgroundColor: "transparent",
                              }}
                              onClick={() =>
                                handleChildRowClick(record, parentRecord)
                              }
                              disabled={creatingMetasoAgent}
                            >
                              {creatingMetasoAgent ? (
                                <Spin size="small" />
                              ) : (
                                <CheckCircleOutlined className="custom-table-icon" />
                              )}
                            </Button>
                          ) : null,
                      }}
                    />
                    {/* 加载更多 / 阈值提示 */}
                    <div style={{ textAlign: "center", padding: "12px" }}>
                      {isLoadingCandidates ? (
                        <Spin size="small" />
                      ) : thresholdReached ? (
                        <Text type="secondary" style={{ fontSize: "14px" }}>
                          没有更多匹配的 Agent，
                          <a
                            href="#"
                            onClick={(e) => {
                              e.preventDefault(); /* 可跳转到定制页面 */
                            }}
                          >
                            尝试定制
                          </a>
                        </Text>
                      ) : hasMore ? (
                        <Button
                          type="link"
                          icon={<DownOutlined />}
                          onClick={() => handleLoadMore(parentRecord)}
                        >
                          加载更多
                        </Button>
                      ) : null}
                    </div>
                  </>
                )}
              </div>
            );
          }}
          expandable={{
            expandIcon: ({ record }) => {
              // 判断是否是秘塔Agent且没有库中候选
              const hasNoCandidate =
                record.isMetaso && !record.roleSuggestion?.libraryAgent;

              if (hasNoCandidate) {
                return (
                  <Tooltip title="没有候选">
                    <SwapOutlined
                      style={{
                        fontSize: "28px",
                        cursor: "not-allowed",
                        opacity: 0.4,
                        color: "var(--color-text-disabled)",
                      }}
                    />
                  </Tooltip>
                );
              }

              return (
                <SwapOutlined
                  style={{ fontSize: "28px", cursor: "pointer" }}
                  onClick={() => onExpandun(record)}
                />
              );
            },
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
