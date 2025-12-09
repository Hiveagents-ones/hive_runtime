// Work.tsx
import { useState, useEffect, useRef } from "react";
import { Input, Button, Tree, Checkbox, Image } from "antd";
import {
  SearchOutlined,
  DownloadOutlined,
  EyeOutlined,
  DoubleLeftOutlined,
} from "@ant-design/icons";
import type { GetProps, CheckboxProps } from "antd";
import { DndContext } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import styles from "./Work.module.css";
import { treeData, docItemList } from "../../data/MockWork";
import PokeBall from "@/components/PokeBall/Poke";
import { pokeBallEventManager } from "@/components/PokeBall/Poke";

type DirectoryTreeProps = GetProps<typeof Tree.DirectoryTree>;

const { DirectoryTree } = Tree;

const Work = () => {
  const [searchText, setSearchText] = useState("");

  const onSearch = (value: string) => {
    console.log("搜索内容:", value);
  };

  const onSelect: DirectoryTreeProps["onSelect"] = (keys, info) => {
    console.log("Trigger Select", keys, info);
  };

  const onExpand: DirectoryTreeProps["onExpand"] = (keys, info) => {
    console.log("Trigger Expand", keys, info);
  };
  const onChange: CheckboxProps["onChange"] = (e) => {
    console.log(`checked = ${e.target.checked}`);
  };

  const [pokePosition, setPokePosition] = useState({
    x: 20,
    y: window.innerHeight - 80,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });

  // 监听窗口大小变化
  useEffect(() => {
    const updatePageSize = () => {
      setPageSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    updatePageSize();
    window.addEventListener("resize", updatePageSize);

    return () => {
      window.removeEventListener("resize", updatePageSize);
    };
  }, []);

  const handleDragEnd = (event: DragEndEvent) => {
    const { delta } = event;
    const ballSize = 60; // PokeBall 的尺寸

    // 计算新位置
    let newX = pokePosition.x + delta.x;
    let newY = pokePosition.y + delta.y;

    // 限制在页面范围内
    // 左侧边界
    if (newX < 0) newX = 0;
    // 右侧边界（考虑球本身的宽度）
    if (newX > pageSize.width - ballSize) newX = pageSize.width - ballSize;
    // 顶部边界
    if (newY < 0) newY = 0;
    // 底部边界（考虑球本身的高度）
    if (newY > pageSize.height - ballSize) newY = pageSize.height - ballSize;

    setPokePosition({ x: newX, y: newY });
  };

  // 初始位置在左下角，并随着窗口大小调整
  useEffect(() => {
    const ballSize = 60;
    setPokePosition({
      x: 20,
      y: window.innerHeight - ballSize - 20,
    });
  }, [pageSize.height]);

  // 精灵球点击事件
  const handlePokeBallEvent = (eventType: string, data?: any) => {
    switch (eventType) {
      case "click":
        console.log("PokeBall 被点击了！", data);
        break;
      case "dragStart":
        console.log("开始拖动 PokeBall");
        break;
      case "dragEnd":
        console.log("停止拖动 PokeBall", data);
        break;
    }
  };
  useEffect(() => {
    // 1. 订阅点击事件
    const unsubscribe = pokeBallEventManager.subscribe("click", (data: any) => {
      console.log("HomePage: PokeBall 被点击了", data);
    });
    // 清理订阅
    return () => {
      unsubscribe();
    };
  });
  return (
    <div className={styles.workContainer} ref={containerRef}>
      <DndContext onDragEnd={handleDragEnd}>
        <PokeBall
          position={pokePosition}
          onPokeBallEvent={handlePokeBallEvent}
        />
      </DndContext>
      <div className={styles.workBody}>
        {/* sidebar */}
        <div className={styles.sidebar}>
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
                onSelect={onSelect}
                onExpand={onExpand}
                treeData={treeData}
                className={styles.customTree}
              />
            </div>
          </div>
          {/* Doc */}
          <div className={styles.docBody}>
            <div className={styles.docHeader}>
              <div className={styles.docTitle}>
                <Checkbox
                  onChange={onChange}
                  className={styles.docHeadCheckbox}
                ></Checkbox>
                <div className={styles.name}>documents</div>
                <div className={styles.docCount}>18 files</div>
              </div>
              <Button type="primary" className={styles.docAllBtn}>
                Download
              </Button>
            </div>
            <div className={styles.docList}>
              {docItemList.map((item) => (
                <div className={styles.docItem} key={item.id}>
                  <div className={styles.dcItemCheckboxBody}>
                    <Checkbox
                      onChange={onChange}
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
      {/* ball */}
      <div className={styles.ball}></div>
    </div>
  );
};

export default Work;
