// Work.tsx
import { useState } from "react";
import { Input, Button, Tree, Checkbox, Image } from "antd";
import {
  SearchOutlined,
  DownloadOutlined,
  EyeOutlined,
  DoubleLeftOutlined,
} from "@ant-design/icons";
import type { GetProps, CheckboxProps } from "antd";
import { DndContext } from "@dnd-kit/core";
import styles from "./Work.module.css";
import { treeData, docItemList } from "../../data/MockWork";
import Poke from "@/components/PokeBall/Poke";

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

  const handlePokeClick = () => {
    console.log("悬浮球被点击了！");
    // alert("悬浮球被点击了！");
    // 在这里添加你的点击处理逻辑
  };
  return (
    <DndContext>
      <Poke onClick={handlePokeClick} />

      <div className={styles.workContainer}>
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
    </DndContext>
  );
};

export default Work;
