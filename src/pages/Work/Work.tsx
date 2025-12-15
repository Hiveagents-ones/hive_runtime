// Work.tsx
import { use, useEffect, useState } from "react";
import { Input, Button, Tree, Checkbox, Image } from "antd";
import {
  SearchOutlined,
  DownloadOutlined,
  EyeOutlined,
  DoubleLeftOutlined,
} from "@ant-design/icons";
import type { GetProps } from "antd";
import { DndContext } from "@dnd-kit/core";
import styles from "./Work.module.css";
import type { CheckboxChangeEvent } from "antd/es/checkbox";
import type { WorkProps, DocItemProps } from "@/type/work";
import { treeData, docItemList } from "../../data/MockWork";
import Poke from "@/components/PokeBall/Poke";
import PokeChat from "@/components/PokeChat/PokeChat";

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

// 处理treeData，添加自定义渲染
const customTreeData = renderTreeNodes(treeData);

const Work: React.FC<WorkProps> = ({ onClosePage }) => {
  const [searchText, setSearchText] = useState("");
  const [pokeChatVisible, setPokeChatVisible] = useState(false);
  const [pokeChatKey, setPokeChatKey] = useState(0);
  const [docAllDownload, setDocAllDownload] = useState<boolean>(false);
  const [docItems, setDocItems] = useState<DocItemProps[]>(docItemList);

  const onSearch = (value: string) => {
    console.log("搜索内容:", value);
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
    const allChecked = docItems.every((item) => item.checked);
    setDocAllDownload(allChecked);
  }, [docItems]);

  const handleTogglePokeChat = () => {
    if (!pokeChatVisible) {
      // 打开时重置key，强制重新挂载组件
      setPokeChatKey((prev) => prev + 1);
    }
    setPokeChatVisible(!pokeChatVisible);
  };

  // 可选的事件处理函数
  const handlePokeChatClose = () => {
    console.log("PokeChat关闭了");
    setPokeChatVisible(false);
  };

  const handleMessageSend = (content: string) => {
    console.log("发送消息:", content);
  };

  const handleConfirmClick = () => {
    console.log("确认需求按钮被点击");
  };

  const handleClose = () => {
    if (onClosePage) {
      onClosePage();
    }
  };

  return (
    <DndContext>
      <Poke onClick={handleTogglePokeChat} />

      <div className={styles.workContainer}>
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
                  <div className={styles.count}>156 files</div>
                </div>
                <Button type="primary" className={styles.downAllBtn}>
                  Download All
                </Button>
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
              </div>
            </div>
            {/* Doc */}
            <div className={styles.docBody}>
              <div className={styles.docHeader}>
                <div className={styles.docTitle}>
                  <Checkbox
                    onChange={onSelectAllDoc}
                    checked={docAllDownload}
                    className={styles.docHeadCheckbox}
                  ></Checkbox>
                  <div className={styles.docTitleName}>documents</div>
                  <div className={styles.docCount}>18 files</div>
                </div>
                <Button type="primary" className={styles.docAllBtn}>
                  Download
                </Button>
              </div>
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
                        <Image width="100%" alt="basic" src={item.imgSrc} />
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
                      <div className={styles.docOptions}>
                        <EyeOutlined />
                        preview
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        {/* chat  */}
        {pokeChatVisible && (
          <PokeChat
            key={pokeChatKey}
            visible={true}
            showChat={true}
            showRecord={false}
            onClose={handlePokeChatClose}
            onMessageSend={handleMessageSend}
            onConfirmClick={handleConfirmClick}
          />
        )}
      </div>
    </DndContext>
  );
};

export default Work;
