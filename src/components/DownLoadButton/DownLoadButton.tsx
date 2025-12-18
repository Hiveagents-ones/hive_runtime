import React, { useState } from "react";
import { Button } from "antd";
import { DownloadOutlined } from "@ant-design/icons";
import styles from "./DownLoadButton.module.css";
import type { DownLoadButtonProps } from "@/type/downloadbutton";
const DownLoadButton: React.FC<DownLoadButtonProps> = ({ onDownload }) => {
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    if (onDownload) {
      setLoading(true);
      try {
        await onDownload();
      } finally {
        setLoading(false);
      }
    }
  };
  return (
    <Button
      loading={loading}
      type="primary"
      className={styles.downloadBtn}
      onClick={handleClick}
    >
      Download All <DownloadOutlined />
    </Button>
  );
};
export default DownLoadButton;
