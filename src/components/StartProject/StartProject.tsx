import { useState, useRef, useEffect, useCallback } from "react";
import React from "react";
import {
  ArrowLeftOutlined,
  SwapOutlined,
  CheckCircleOutlined,
} from "@ant-design/icons";
import { Space, Table, Typography, Popover, Button } from "antd";
import { PDFViewer } from "../../components";
import type { TableColumnsType } from "antd";
import { Avatar } from "../Avatar";
import { useNavigate, useLocation } from "react-router-dom";
import "./StartProject.css";
const { Text } = Typography;

export interface ExpandedDataType {
  key: React.Key;
  date: string;
  platform: string;
  name: string;
  upgradeNum: string;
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
  version: string;
  upgradeNum: string;
  createdAt: string;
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
  const initialParentData: DataType[] = []; //一级表格的数据
  const navigate = useNavigate();
  const location = useLocation();

  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };
  const p = [
    {
      key: 1,
      name: "This is production name",
      id: 1,
      platform: "https://via.placeholder.com/40/6A8FEC/fff?text=A1",
      version: "10.3.4.5654",
      upgradeNum:
        "New York No. 1 Lake ParkNew YorkNew York No. 1 Lake ParkNew YorkNew York No. 1 Lake ParkNew YorkNew York No. 1 Lake ParkNew York",
      createdAt: "2014-12-24 23:12:00",
    },
    {
      key: 2,
      name: "This is production name",
      id: 2,
      platform: "https://via.placeholder.com/40/6A8FEC/fff?text=A1",
      version: "10.3.4.5654",
      upgradeNum:
        "New York No. 1 Lake ParkNew YorkNew York No. 1 Lake ParkNew YorkNew York No. 1 Lake ParkNew YorkNew York No. 1 Lake ParkNew York",
      createdAt: "2014-12-24 23:12:00",
    },
  ];
  const [, setMessagesAtBottom] = useState(true);
  const [, setMessagesAtTop] = useState(true);
  const [, setRequirementsAtBottom] = useState(true);
  const [, setRequirementsAtTop] = useState(true);
  const [parentData, setParentData] = useState(p);
  const [selectRowKey, setSelectRowKey] = useState<React.Key>("");
  const messagesRef = useRef<HTMLDivElement>(null);
  const requirementsRef = useRef<HTMLDivElement>(null);
  const title = (
    <div
      style={{
        textDecoration: "underline solid 1px #555454ff",
        color: "#484747ff",
        fontSize: "18px",
      }}
    >
      What can Agent No.1 actually do?
    </div>
  );
  const getContent = (param: string) => {
    return (
      <div style={{ height: "380px" }}>
        <p style={{ fontSize: "16x", color: "#515353" }}>{param}</p>
        <div>
          <p
            style={{
              textDecoration: "underline solid 1px #555454ff",
              fontSize: "18px",
            }}
          >
            Preview:
          </p>
          <div style={{ textAlign: "center" }}>
            {/* <Image
              preview={true}
              width={344}
              height={221}
              src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png"
            />
              <p
            style={{
              textDecoration: "underline solid 1px #a3a3a3ff",
              color:'#a3a3a3ff',
              fontSize: "18px",
              lineHeight:'45px',
            }}
          >
           Learn more  →
          </p> */}
            <PDFViewer />
          </div>
        </div>
      </div>
    );
  };
  const menuFun = () => {
    navigate("/homePage", {
      state: { messages, requirements },
    });
  };
  const onExpandun = (record: any, e: any, onExpand: any) => {
    // setPprentData(record)
    onExpand(record, e);
  };

  const onReplaceRow = useCallback((record: any) => {
    console.log(record);
    console.log(parentData);
    setParentData(
      parentData.map((item) => (item.id === record.id ? record : item))
    );
  }, []);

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
    //二级表格的数据
    const columns1: TableColumnsType<ExpandedDataType> = [
      {
        title: "",
        width: 80,
        dataIndex: ["date", "platform"],
        key: "platform",
        render: (_text, record) => (
          <Space align="center">
            <Avatar src={record.platform} alt={record.name} />
            <Text type="secondary">{record.date}</Text>
          </Space>
        ),
      },
      { title: "", width: 80, dataIndex: "name", key: "name" },
      {
        title: "",
        width: 120,
        dataIndex: "upgradeNum",
        key: "upgradeNum",
        render: (text, record) => (
          <div>
            <span style={{ textAlign: "left" }}>{record.upgradeNum}</span>
            <div style={{ textAlign: "right" }}>
              <Popover
                placement="leftTop"
                title={title}
                content={getContent(text)}
                style={{ width: "900px", padding: "800px" }}
                trigger="click"
                overlayStyle={{ width: "550px" }}
              >
                <span
                  style={{
                    textAlign: "right",
                    color: "#ababaa",
                    cursor: "pointer",
                  }}
                >
                  ... More
                </span>
              </Popover>
            </div>
          </div>
        ),
      },
      Table.EXPAND_COLUMN,
    ];
    const data = [
      {
        key: 1,
        id: 1,
        date: "2014-12-24 23:12:00",
        platform: "https://via.placeholder.com/40/6A8FEC/fff?text=A1",
        name: "This is production name",
        upgradeNum: "Upgraded: 56",
      },
    ];
    // for (let i = 0; i < 3; ++i) {
    //   data.push({
    //     key: i.toString(),
    //     date: "2014-12-24 23:12:00",
    //     platform: "https://via.placeholder.com/40/6A8FEC/fff?text=A1",
    //     name: "This is production name",
    //     upgradeNum: "Upgraded: 56",
    //   });
    // }
    return (
      <Table
        className="custom-table"
        columns={columns1}
        showHeader={false}
        dataSource={data}
        onRow={(record) => {
          return {
            onMouseEnter: () => setSelectRowKey(record.key),
            // 鼠标移入行
          };
        }}
        expandable={{
          expandedRowRender,
          expandIcon: ({ record }) =>
            selectRowKey === record.key ? (
              <Button
                style={{ border: "none", backgroundColor: "transparent" }}
                onClick={() => onReplaceRow(record)}
              >
                <CheckCircleOutlined
                  style={{
                    fontSize: "22px",
                    borderRadius: "50px",
                    boxShadow: "5px 5px 8px #ccc",
                  }}
                />
              </Button>
            ) : (
              ""
            ),
        }}
        pagination={false}
      />
    );
  };
  const columns2: TableColumnsType<DataType> = [
    {
      title: "Member(6)",
      width: 120,
      dataIndex: ["createdAt", "platform"],
      key: "platform",
      render: (_text, record) => (
        <Space align="center">
          <Avatar src={record?.platform} alt={record?.name} />
          <Text type="secondary">{record?.createdAt}</Text>
        </Space>
      ),
    },
    { title: "Name", width: 100, dataIndex: "name", key: "name" },
    { title: "Duty", width: 100, dataIndex: "version", key: "version" },
    {
      title: "Detail",
      width: 180,
      dataIndex: "upgradeNum",
      key: "upgradeNum",
      render: (text, record) => (
        <div>
          <span style={{ textAlign: "left" }}>{record?.upgradeNum}</span>
          <div style={{ textAlign: "right" }}>
            <Popover
              placement="leftTop"
              title={title}
              content={getContent(text)}
              trigger="click"
              overlayStyle={{ width: "550px" }}
            >
              <span
                style={{
                  textAlign: "right",
                  color: "#ababaa",
                  cursor: "pointer",
                }}
              >
                ... More
              </span>
            </Popover>
          </div>
        </div>
      ),
    },
    Table.EXPAND_COLUMN,
  ];

  for (let i = 0; i < 3; ++i) {
    initialParentData.push({
      key: i.toString(),
      name: "This is production name",
      platform: "https://via.placeholder.com/40/6A8FEC/fff?text=A1",
      version: "10.3.4.5654",
      upgradeNum:
        "New York No. 1 Lake ParkNew YorkNew York No. 1 Lake ParkNew YorkNew York No. 1 Lake ParkNew YorkNew York No. 1 Lake ParkNew York",
      createdAt: "2014-12-24 23:12:00",
    });
  }

  return (
    // <div ref={containerRef} className={cn('StartProject-layout', isExpanded && 'StartProject-layout--expanded', className)}>
    <div className="StartProject-layout">
      <div className="StartProject-layout__chat">
        <h2 className="StartProject-layout__chat-title">
          <ArrowLeftOutlined
            style={{ fontSize: "20px", marginRight: "10px" }}
            onClick={menuFun}
          />
          <span style={{ fontSize: "20px" }}>Back to your demands</span>
        </h2>
        <h2>
          <span className="StartProject-layout__Project">Project 1</span>
          <span className="StartProject-layout__Project_title2">
            ALLOCATION
          </span>
        </h2>
        <Table
          columns={columns2}
          pagination={false}
          expandable={{
            expandedRowRender,
            expandIcon: ({ onExpand, record }) => (
              <SwapOutlined
                style={{ fontSize: "20px" }}
                onClick={(e) => onExpandun(record, e, onExpand)}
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
            Start!
          </Button>{" "}
          <span className="StartProject-layout-Button-span">≈$50/round</span>
        </div>
        <div>
          <span className="StartProject-layout-span">
            We may add or archive some agents during the working progress for
            less tokens and better results.
          </span>
        </div>
      </div>
    </div>
  );
}

export default StartProject;
