import { DownloadOutlined } from '@ant-design/icons';
import { FormattedMessage, useLocation } from '@umijs/max';
import { Popover, Typography } from 'antd';
import React, { useRef } from 'react';
import styles from './index.module.css';

/**
 * 生成区块名称。
 * 按路径和连字符分词，统一首字母大写后拼接。
 */
const firstUpperCase = (pathString: string): string =>
  pathString
    .replace('.', '')
    .split(/\/|-/)
    .map((s) => s.toLowerCase().replace(/( |^)[a-z]/g, (l) => l.toUpperCase()))
    .filter(Boolean)
    .join('');

interface BlockCodeViewProps {
  // 数据请求地址。
  url: string;
}

/**
 * 展示区块安装命令。
 * 按当前路由生成可复制的 Umi 区块命令。
 */
const BlockCodeView: React.FC<BlockCodeViewProps> = ({ url }) => {
  const blockUrl = `npx umi block add ${firstUpperCase(url)} --path=${url}`;
  return (
    <div className={styles.copyBlockView}>
      <Typography.Paragraph
        copyable={{ text: blockUrl }}
        style={{ display: 'flex' }}
      >
        <pre>
          <code className={styles.copyBlockCode}>{blockUrl}</code>
        </pre>
      </Typography.Paragraph>
    </div>
  );
};

/**
 * "复制 block 命令" 浮窗按钮，原 ant-design-pro v3 的 doc helper 迁移版本。
 * 将复制操作与当前代码片段绑定。
 */
const CopyBlock: React.FC = () => {
  const location = useLocation();
  const containerRef = useRef<HTMLDivElement>(null);
  return (
    <Popover
      title={
        <FormattedMessage
          id="app.preview.down.block"
          defaultMessage="下载此页面到本地项目"
        />
      }
      placement="topLeft"
      content={<BlockCodeView url={location.pathname} />}
      trigger="click"
      getPopupContainer={(dom) => containerRef.current ?? dom}
    >
      <div className={styles.copyBlock} ref={containerRef}>
        <DownloadOutlined />
      </div>
    </Popover>
  );
};

export default CopyBlock;
