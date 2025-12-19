import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Statistic, Tree, Spin } from "antd";
import {
  DownOutlined,
  UpOutlined,
  FilePdfFilled,
  FileExcelFilled,
  SettingOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";
import CountUp from "react-countup";
import type { StatisticProps, TreeDataNode, GetProps } from "antd";
import type { Message, Requirement } from "../../components";
import styles from "./Delivery.module.css";
import { Dock, DockIcon } from "../../components/Dock/index";
import { AnimatedThemeToggler } from "../../components/AnimatedThemeToggler/index";
import { Avatar } from "../../components/Avatar/index";
import { ChevronRight, ChevronLeft } from "lucide-react";
import { projectApi, fileApi } from "@/api";
import type { ProjectStats, FileTree, Folder, File as ApiFile } from "@/api";
import { useAppContext } from "@/contexts/AppContext";
import Loading from "@/components/Loading/Loading";
import DownLoadButton from "@/components/DownLoadButton/DownLoadButton";

const formatter: StatisticProps["formatter"] = (value) => (
  <CountUp end={value as number} separator="," />
);

type DirectoryTreeProps = GetProps<typeof Tree.DirectoryTree>;

const { DirectoryTree } = Tree;

// 文件类型分组显示
interface FileGroup {
  id: number;
  type: "pdf" | "excel" | "other";
  name: string;
  expanded: boolean;
  files: { id: number; name: string }[];
}

// 将 API 文件树转换为 antd TreeDataNode 格式
function convertToTreeData(
  folders: Folder[],
  rootFiles: ApiFile[]
): TreeDataNode[] {
  const result: TreeDataNode[] = [];

  // 处理文件夹
  folders.forEach((folder) => {
    const folderNode: TreeDataNode = {
      title: folder.name,
      key: `folder-${folder.id}`,
      children: [],
    };

    // 添加子文件夹
    if (folder.children && folder.children.length > 0) {
      const childNodes = convertToTreeData(folder.children, []);
      folderNode.children = [...(folderNode.children || []), ...childNodes];
    }

    // 添加文件夹内的文件
    if (folder.files && folder.files.length > 0) {
      folder.files.forEach((file) => {
        (folderNode.children as TreeDataNode[]).push({
          title: file.name,
          key: `file-${file.id}`,
          isLeaf: true,
        });
      });
    }

    result.push(folderNode);
  });

  // 添加根目录文件
  rootFiles.forEach((file) => {
    result.push({
      title: file.name,
      key: `file-${file.id}`,
      isLeaf: true,
    });
  });

  return result;
}

// 根据文件扩展名判断类型
function getFileTypeGroup(fileName: string): "pdf" | "excel" | "other" {
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "pdf";
  if (["xlsx", "xls", "csv"].includes(ext || "")) return "excel";
  return "other";
}

// 将文件列表按类型分组
function groupFilesByType(files: ApiFile[]): FileGroup[] {
  const groups: Record<string, FileGroup> = {
    pdf: { id: 1, type: "pdf", name: "Pdf Type", expanded: true, files: [] },
    excel: {
      id: 2,
      type: "excel",
      name: "Excel Type",
      expanded: true,
      files: [],
    },
  };

  files.forEach((file) => {
    const typeGroup = getFileTypeGroup(file.name);
    if (typeGroup !== "other" && groups[typeGroup]) {
      groups[typeGroup].files.push({ id: file.id, name: file.name });
    }
  });

  // 只返回有文件的分组
  return Object.values(groups).filter((g) => g.files.length > 0);
}

const Delivery = () => {
  const appRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { project } = useAppContext();
  // API 数据状态
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const [treeData, setTreeData] = useState<TreeDataNode[]>([]);
  const [fileItems, setFileItems] = useState<FileGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentProjectId, setCurrentProjectId] = useState<number | null>(null);

  const prevProjectIdRef = useRef<number | null>(null);
  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };

  // 当 project 变化时更新 projectId
  useEffect(() => {
    if (project?.id && project.id !== prevProjectIdRef.current) {
      setCurrentProjectId(project.id);
      prevProjectIdRef.current = project.id;
    }
  }, [project]);

  // 加载数据
  useEffect(() => {
    async function fetchData() {
      if (!currentProjectId) {
        return;
      }

      console.log("获取项目数据，项目ID:", currentProjectId);

      try {
        setLoading(true);
        const [statsData, fileTreeData, filesData] = await Promise.all([
          projectApi.getProjectStats(currentProjectId),
          fileApi.getFileTree(currentProjectId),
          fileApi.getFiles({ project: currentProjectId }),
        ]);

        setStats(statsData);

        const convertedTree = convertToTreeData(
          fileTreeData.folders,
          fileTreeData.rootFiles
        );
        setTreeData(convertedTree);

        const groupedFiles = groupFilesByType(filesData);
        setFileItems(groupedFiles);

        console.log("项目数据获取完成");
      } catch (err) {
        console.error("获取项目数据失败:", err);
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, [currentProjectId]);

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

  // 解析 runTime 字符串
  const parseRunTime = (runTime: string) => {
    const match = runTime.match(/(\d+)h(\d+)mins?/);
    if (match) {
      return { hours: parseInt(match[1]), minutes: parseInt(match[2]) };
    }
    const hoursMatch = runTime.match(/(\d+)\s*h/);
    const minsMatch = runTime.match(/(\d+)\s*min/);
    return {
      hours: hoursMatch ? parseInt(hoursMatch[1]) : 0,
      minutes: minsMatch ? parseInt(minsMatch[1]) : 0,
    };
  };

  // if (loading) {
  //   return (
  //     <div
  //       className={styles.deliveryContainer}
  //       style={{
  //         display: "flex",
  //         justifyContent: "center",
  //         alignItems: "center",
  //         minHeight: "400px",
  //       }}
  //     >
  //       <Spin size="large" />
  //     </div>
  //   );
  // }

  const runTimeData = stats
    ? parseRunTime(stats.runTime)
    : { hours: 0, minutes: 0 };

  const handleOverview = useCallback(() => {
    navigate("/overviewHistory", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);

  return (
    <>
      {loading ? (
        <Loading />
      ) : (
        <div className={styles.deliveryContainer} ref={appRef}>
          <div className={styles.deliveryBox}>
            {/* header */}
            <div className={styles.deliveryHeader}>
              <div className={styles.headerItem}>
                <div className={styles.headerItemNumber}>
                  <Statistic
                    value={stats?.memberCount ?? 0}
                    valueStyle={{
                      fontSize: "50px",
                      fontWeight: "600",
                      color: "var(--v-text-primary-color)",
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
                      value={runTimeData.hours}
                      valueStyle={{
                        fontSize: "50px",
                        fontWeight: "600",
                        color: "var(--v-text-primary-color)",
                      }}
                      formatter={formatter}
                    />
                  </div>
                  <div className={styles.headerItemTime}>h</div>
                  <div className={styles.headerItemNumber}>
                    <Statistic
                      value={runTimeData.minutes}
                      valueStyle={{
                        fontSize: "50px",
                        fontWeight: "600",
                        color: "var(--v-text-primary-color)",
                      }}
                      formatter={formatter}
                    />
                  </div>
                  <div className={styles.headerItemTime}>mins</div>
                </div>

                <div className={styles.headerItemText}>Run Time</div>
              </div>
              <div className={styles.headerItem}>
                <Statistic
                  value={stats?.creditsUsage ?? 0}
                  valueStyle={{
                    fontSize: "50px",
                    fontWeight: "600",
                    color: "var(--v-text-primary-color)",
                  }}
                  formatter={formatter}
                />
                <div className={styles.headerItemText}>Credits Usage</div>
              </div>
              <div className={styles.headerItem}>
                <div className={styles.headerItemBody}>
                  <div className={styles.headerItemUnit}>$</div>
                  <Statistic
                    value={stats?.totalCost ?? 0}
                    valueStyle={{
                      fontSize: "50px",
                      fontWeight: "600",
                      color: "var(--v-text-primary-color)",
                    }}
                    formatter={formatter}
                  />
                </div>

                <div className={styles.headerItemText}>Cost</div>
              </div>
            </div>
            <div className={styles.deliveryBody}>
              <div className={styles.treeBody}>
                <div className={styles.deliveryBodyHeader}>
                  <div className={styles.bodyHeaderItem}>
                    <div className={styles.headerItemTitle}>File Tree</div>
                    <DownLoadButton />
                  </div>
                </div>
                <div
                  className={`${styles.deliveryDetail} ${styles.fileTreeBody}`}
                >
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
                    <DownLoadButton />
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
                                    {
                                      "--item-index": index,
                                    } as React.CSSProperties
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
                <SettingOutlined style={{ color: "#4f4d4d" }} />
              </DockIcon>
              <DockIcon>
                <ClockCircleOutlined
                  style={{ color: "#4f4d4d" }}
                  onClick={() => handleOverview()}
                />
              </DockIcon>
              <DockIcon>
                <AnimatedThemeToggler />
              </DockIcon>
            </Dock>
          </div>
        </div>
      )}
    </>
  );
};

export default Delivery;
