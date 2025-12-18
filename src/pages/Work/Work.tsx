// Work.tsx
import { useEffect, useState, useRef } from "react";
import { Input, Button, Tree, Checkbox, Image, Spin, Empty } from "antd";
import {
  SearchOutlined,
  DownloadOutlined,
  EyeOutlined,
  DoubleLeftOutlined,
} from "@ant-design/icons";
import type { GetProps, TreeDataNode } from "antd";
import { DndContext } from "@dnd-kit/core";
import styles from "./Work.module.css";
import type { CheckboxChangeEvent } from "antd/es/checkbox";
import type { WorkProps, DocItemProps } from "@/type/work";
import { fileApi } from "@/api";
import type { Folder, File as ApiFile } from "@/api";
import Loading from "@/components/Loading/Loading";
import DownLoadButton from "@/components/DownLoadButton/DownLoadButton";

type DirectoryTreeProps = GetProps<typeof Tree.DirectoryTree>;

const { DirectoryTree } = Tree;

// 自定义树节点渲染
const renderTreeNodes = (data: any[]) => {
  return data.map((item) => {
    const nodeProps = {
      ...item,
      title: (
        <div className={styles.treeNode}>
          <span className={styles.treeNodeContent}>
            {/* 原有的图标和标题容器，确保不换行 */}
            <span className={styles.treeNodeIconTitle}>
              {item.icon && (
                <span className={styles.treeNodeIcon}>{item.icon}</span>
              )}
              <span className={styles.treeNodeTitle}>{item.title}</span>
            </span>
            {/* 下载按钮容器，默认隐藏 */}
            <span className={styles.treeNodeActions}>
              <Button
                type="text"
                size="small"
                icon={<DownloadOutlined />}
                className={styles.downloadBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  console.log("下载文件:", item.title);
                }}
              />
            </span>
          </span>
        </div>
      ),
    };

    if (item.children) {
      nodeProps.children = renderTreeNodes(item.children);
    }

    return nodeProps;
  });
};

// 将 API 文件树转换为 antd TreeDataNode 格式
function convertToTreeData(
  folders: Folder[],
  rootFiles: ApiFile[]
): TreeDataNode[] {
  const result: TreeDataNode[] = [];

  folders.forEach((folder) => {
    const folderNode: TreeDataNode = {
      title: folder.name,
      key: `folder-${folder.id}`,
      children: [],
    };

    if (folder.children && folder.children.length > 0) {
      const childNodes = convertToTreeData(folder.children, []);
      folderNode.children = [...(folderNode.children || []), ...childNodes];
    }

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

  rootFiles.forEach((file) => {
    result.push({
      title: file.name,
      key: `file-${file.id}`,
      isLeaf: true,
    });
  });

  return result;
}

// 将 API 文件转换为文档列表格式
function convertToDocItems(files: ApiFile[]): DocItemProps[] {
  return files.map((file) => ({
    id: file.id,
    name: file.name,
    introduction:
      file.description ||
      `文件类型: ${file.fileType}，大小: ${(file.size / 1024).toFixed(1)}KB`,
    imgSrc:
      file.thumbnailUrl ||
      "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
    checked: false,
    size: 10021,
    url: "",
    preview: false,
  }));
}

const Work: React.FC<WorkProps> = ({ onClosePage, projectId }) => {
  const [searchText, setSearchText] = useState("");
  const [docAllDownload, setDocAllDownload] = useState<boolean>(false);
  const [docItems, setDocItems] = useState<DocItemProps[]>([]);
  const [treeData, setTreeData] = useState<TreeDataNode[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [fileCount, setFileCount] = useState(0);
  const [previewVisible, setPreviewVisible] = useState(false);

  // 加载文件数据
  useEffect(() => {
    async function fetchData() {
      if (!projectId) {
        return;
      }
      try {
        setLoading(true);
        const [fileTreeData, filesData] = await Promise.all([
          fileApi.getFileTree(projectId),
          fileApi.getPreviewFiles({ project: projectId, page: 1 }),
        ]);
        // console.log("filesData:", filesData);

        // 转换文件树
        const convertedTree = convertToTreeData(
          fileTreeData.folders,
          fileTreeData.rootFiles
        );
        setTreeData(convertedTree);
        setFileCount(fileTreeData.totalFiles);

        // 转换文档列表（过滤出文档类型）
        // const docFiles = filesData.filter(
        //   (f) =>
        //     ["document", "spreadsheet", "presentation"].includes(f.fileType) ||
        //     f.name.match(/\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|md)$/i)
        // );
        setDocItems(convertToDocItems(filesData));
      } catch (err) {
        console.error("Failed to fetch file data:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [projectId]);

  // 处理treeData，添加自定义渲染
  const customTreeData = renderTreeNodes(treeData);

  const searchFile = async (name: string) => {
    if (!projectId) {
      return;
    }
    try {
      const file = await fileApi.searchPreviewFiles(name, projectId);
      // console.log("files:", file);
      setDocItems(convertToDocItems(file));
    } catch (err) {
      console.error("Failed to fetch file data:", err);
    }
  };

  const onSearch = (value: string) => {
    // console.log("搜索内容:", value);
    searchFile(value);
  };

  const onExpand: DirectoryTreeProps["onExpand"] = (keys, info) => {
    console.log("Trigger Expand", keys, info);
  };

  const onSelectAllDoc = (e: CheckboxChangeEvent) => {
    const checked = e.target.checked;
    setDocAllDownload(checked);
    setDocItems((prevItems) => prevItems.map((item) => ({ ...item, checked })));
  };
  const onSelectDocItem = (itemId: number) => {
    return (e: CheckboxChangeEvent) => {
      const checked = e.target.checked;
      console.log("checked value:", checked);

      setDocItems((prevItems) =>
        prevItems.map((item) =>
          item.id === itemId ? { ...item, checked: checked } : item
        )
      );
    };
  };

  useEffect(() => {
    // 监听docItems变化，并更新docAllDownload状态
    if (docItems.length > 0) {
      const allChecked = docItems.every((item) => item.checked);
      setDocAllDownload(allChecked);
    }
  }, [docItems]);

  const handleClose = () => {
    if (onClosePage) {
      onClosePage();
    }
  };

  const getDocPreview = (id: number) => {
    setDocItems((prevItems) =>
      prevItems.map((item) => ({
        ...item,
        preview: item.id === id,
      }))
    );
  };

  const closeDocPreview = (id: number) => {
    setDocItems((prevItems) =>
      prevItems.map((item) => ({
        ...item,
        preview: item.id === id ? !item.preview : item.preview,
      }))
    );
  };

  return (
    <DndContext>
      <div className={styles.workContainer}>
        {loading ? (
          <Loading />
        ) : (
          <div className={styles.workBody}>
            {/* sidebar */}
            <div className={styles.sidebar} onClick={handleClose}>
              <DoubleLeftOutlined />
            </div>
            {/* search */}
            <div className={styles.search}>
              <div className={styles.inputBody}>
                <Input
                  placeholder="Search for sth"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onPressEnter={() => onSearch(searchText)}
                  suffix={<SearchOutlined style={{ color: "#999" }} />}
                  className={styles.customInput}
                />
              </div>
            </div>

            <div className={styles.filesDocBody}>
              {/* Files */}
              <div className={styles.filesBody}>
                <div className={styles.header}>
                  <div className={styles.title}>
                    <div className={styles.name}>Files</div>
                    <div className={styles.count}>{fileCount} files</div>
                  </div>
                  {/* <Button type="primary" className={styles.downAllBtn}>
                    Download All
                  </Button> */}
                  <div className={styles.downAllBtn}>
                    <DownLoadButton />
                  </div>
                </div>
                <div className={styles.filesList}>
                  <DirectoryTree
                    multiple
                    defaultExpandAll
                    selectable={false}
                    onExpand={onExpand}
                    treeData={customTreeData}
                    className={styles.customTree}
                  />
                  {/* {loading ? (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      padding: "40px",
                    }}
                  >
                    <Spin />
                  </div>
                ) : (
                  <DirectoryTree
                    multiple
                    defaultExpandAll
                    selectable={false}
                    onExpand={onExpand}
                    treeData={customTreeData}
                    className={styles.customTree}
                  />
                )} */}
                </div>
              </div>
              <div className={styles.docBody}>
                <div className={styles.docHeader}>
                  <div className={styles.docTitle}>
                    <Checkbox
                      onChange={onSelectAllDoc}
                      checked={docAllDownload}
                      className={styles.docHeadCheckbox}
                    ></Checkbox>
                    <div className={styles.name}>documents</div>
                    <div className={styles.docCount}>
                      {docItems.length} files
                    </div>
                  </div>
                  <DownLoadButton />
                </div>
                {docItems.length > 0 ? (
                  <div className={styles.docList}>
                    {docItems.map((item) => (
                      <div className={styles.docItem} key={item.id}>
                        <div className={styles.dcItemCheckboxBody}>
                          <Checkbox
                            onChange={onSelectDocItem(item.id)}
                            checked={item.checked}
                            className={styles.dcItemCheckbox}
                          ></Checkbox>
                        </div>

                        <div className={styles.docInfo}>
                          <div className={styles.docImg}>
                            <Image
                              width="100%"
                              src={item.imgSrc}
                              preview={{
                                visible: item.preview,
                                onVisibleChange: () => closeDocPreview(item.id),
                              }}
                            />
                          </div>
                          <div className={styles.docName}>{item.name}</div>
                        </div>
                        <div className={styles.docDetailBody}>
                          <div className={styles.docIntroduction}>
                            <div className={styles.docIntroductionText}>
                              {item.introduction}
                            </div>
                          </div>
                          <div className={styles.docOptions}>
                            <DownloadOutlined />
                            Download
                          </div>
                          <div
                            className={styles.docOptions}
                            onClick={() => getDocPreview(item.id)}
                          >
                            <EyeOutlined />
                            preview
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className={styles.docListEmpty}>
                    <Empty />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </DndContext>
  );
};

export default Work;
