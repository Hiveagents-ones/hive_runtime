import { useState, useRef } from "react";
import { Statistic, Tree } from "antd";
import {
  DownloadOutlined,
  DownOutlined,
  UpOutlined,
  FilePdfFilled,
  FileExcelFilled,
} from "@ant-design/icons";
import CountUp from "react-countup";
import type { StatisticProps } from "antd";
import type { GetProps } from "antd";
import styles from "./Delivery.module.css";
import { treeData } from "../../data/MockWork";
import { filesList } from "../../data/MockDelivery";
import { Dock, DockIcon } from "../../components/Dock/index";
import { AnimatedThemeToggler } from "../../components/AnimatedThemeToggler/index";
import { Avatar } from "../../components/Avatar/index";
import { ChevronRight, ChevronLeft } from "lucide-react";

const formatter: StatisticProps["formatter"] = (value) => (
  <CountUp end={value as number} separator="," />
);

type DirectoryTreeProps = GetProps<typeof Tree.DirectoryTree>;

const { DirectoryTree } = Tree;

const Delivery = () => {
  const [fileItems, setFileItems] = useState(filesList);
  const appRef = useRef<HTMLDivElement>(null);
  const onSelect: DirectoryTreeProps["onSelect"] = (keys, info) => {
    console.log("Trigger Select", keys, info);
  };

  const onExpand: DirectoryTreeProps["onExpand"] = (keys, info) => {
    console.log("Trigger Expand", keys, info);
  };

  const toggleExpand = (id: number) => {
    setFileItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, expanded: !item.expanded } : item
      )
    );
  };
  return (
    <div className={styles.deliveryContainer} ref={appRef}>
      {/* header */}
      <div className={styles.deliveryHeader}>
        <div className={styles.headerItem}>
          <div className={styles.headerItemNumber}>
            <Statistic
              value={8}
              valueStyle={{
                fontSize: "50px",
                fontWeight: "600",
              }}
              formatter={formatter}
            />
          </div>
          <div className={styles.headerItemText}>Member</div>
        </div>
        <div className={styles.headerItem}>
          <div className={styles.headerItemBody}>
            <div className={styles.headerItemNumber}>
              <Statistic
                value={1}
                valueStyle={{
                  fontSize: "50px",
                  fontWeight: "600",
                }}
                formatter={formatter}
              />
            </div>
            <div className={styles.headerItemTime}>h</div>
            <div className={styles.headerItemNumber}>
              <Statistic
                value={16}
                valueStyle={{
                  fontSize: "50px",
                  fontWeight: "600",
                }}
                formatter={formatter}
              />
            </div>
            <div className={styles.headerItemTime}>mins</div>
          </div>

          <div className={styles.headerItemText}>Run Timne</div>
        </div>
        <div className={styles.headerItem}>
          <Statistic
            value={11288}
            valueStyle={{
              fontSize: "50px",
              fontWeight: "600",
            }}
            formatter={formatter}
          />
          <div className={styles.headerItemText}>Credits Usage</div>
        </div>
        <div className={styles.headerItem}>
          <div className={styles.headerItemBody}>
            <div className={styles.headerItemUnit}>$</div>
            <Statistic
              value={1128}
              valueStyle={{
                fontSize: "50px",
                fontWeight: "600",
              }}
              formatter={formatter}
            />
          </div>

          <div className={styles.headerItemText}>cost</div>
        </div>
      </div>
      <div className={styles.deliveryBody}>
        <div className={styles.treeBody}>
          <div className={styles.deliveryBodyHeader}>
            <div className={styles.bodyHeaderItem}>
              <div className={styles.headerItemTitle}>File Tree</div>
              <div className={styles.headerItembtn}>
                DownLoad All
                <DownloadOutlined />
              </div>
            </div>
          </div>
          <div className={`${styles.deliveryDetail} ${styles.fileTreeBody}`}>
            <DirectoryTree
              multiple
              defaultExpandAll
              onSelect={onSelect}
              onExpand={onExpand}
              treeData={treeData}
              className={styles.customTree}
            />
          </div>
        </div>
        <div className={styles.fileBody}>
          <div className={styles.deliveryBodyHeader}>
            <div className={styles.bodyHeaderItem}>
              <div className={styles.headerItemTitle}>delivery File</div>
              <div className={styles.headerItembtn}>
                DownLoad All
                <DownloadOutlined />
              </div>
            </div>
          </div>
          <div className={styles.deliveryDetail}>
            {fileItems.map((item) => {
              return (
                <div className={styles.fileItem} key={item.id}>
                  <div className={styles.fileItemHeader}>
                    <div className={styles.fileTypeName}>{item.name}</div>
                    <div
                      className={styles.fileTypeIcon}
                      onClick={() => toggleExpand(item.id)}
                    >
                      {item.expanded ? <UpOutlined /> : <DownOutlined />}
                    </div>
                  </div>
                  {item.expanded && (
                    <div
                      className={`${styles.deliveryFileList} ${
                        item.expanded ? styles.expanded : ""
                      }`}
                    >
                      <div className={styles.deliveryFileListInner}>
                        {item.files.map((file, index) => (
                          <div
                            key={file.id}
                            className={styles.deliveryFileItem}
                            style={
                              { "--item-index": index } as React.CSSProperties
                            }
                          >
                            {item.type === "pdf" && (
                              <FilePdfFilled
                                className={`${styles.fileIcon} ${styles.pdfIcon}`}
                              />
                            )}
                            {item.type === "excel" && (
                              <FileExcelFilled
                                className={`${styles.fileIcon} ${styles.csvIcon}`}
                              />
                            )}
                            <div className={styles.deliveryFileName}>
                              {file.name}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className={styles.previewBody}>
          <div className={styles.deliveryBodyHeader}>
            <div className={styles.bodyHeaderItem}>
              <div className={styles.headerItemTitle}>Preview</div>
            </div>
          </div>
        </div>
      </div>
      <Dock
        className="app-dock"
        draggable
        dragConstraints={appRef}
        collapsible
        defaultCollapsed
        collapsedIcon={<Avatar fallback="M" />}
        expandIcon={<ChevronRight size={18} />}
        collapseIcon={<ChevronLeft size={18} />}
        initialPosition={{ x: 20, y: 20 }}
        iconSize={40}
        iconMagnification={52}
        iconDistance={100}
      >
        <DockIcon>
          <Avatar fallback="M" className="dock-avatar" />
        </DockIcon>
        <DockIcon>
          <AnimatedThemeToggler />
        </DockIcon>
      </Dock>
    </div>
  );
};

export default Delivery;
