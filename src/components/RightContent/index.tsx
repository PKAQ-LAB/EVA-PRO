import { FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons';
import { Button, Tooltip } from 'antd';
import { createStyles } from 'antd-style';
import React, { useEffect, useState } from 'react';
import screenfull from 'screenfull';
import { LangDropdown } from './LangDropdown';
import { VersionDropdown } from './VersionDropdown';

const useStyles = createStyles(({ token, css }) => ({
  action: css`
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    height: 36px !important;
    min-width: 36px;
    padding-inline: 8px !important;
    padding-block: 0 !important;
    border-radius: ${token.borderRadius}px !important;
  `,
}));

/**
 * 切换全屏展示。
 * 用浏览器全屏状态决定进入或退出操作。
 */
export const FullscreenToggle: React.FC = () => {
  const { styles } = useStyles();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    // 浏览器不支持全屏时不注册监听。
    if (!screenfull.isEnabled) return;

    /**
     * 跟随全屏状态。
     * 在浏览器切换全屏后更新按钮显示。
     */
    const onChange = () => setIsFullscreen(screenfull.isFullscreen);
    screenfull.on('change', onChange);
    return () => screenfull.off('change', onChange);
  }, []);

  // 不向不支持全屏的浏览器展示按钮。
  if (!screenfull.isEnabled) return null;

  /**
   * 切换全屏。
   * 按当前全屏元素决定进入或退出全屏。
   */
  const toggle = () => {
    screenfull.toggle();
  };

  return (
    <Tooltip title={isFullscreen ? '退出全屏' : '全屏'}>
      <Button
        type="text"
        className={styles.action}
        icon={
          isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />
        }
        aria-label={isFullscreen ? '退出全屏' : '全屏'}
        onClick={toggle}
      />
    </Tooltip>
  );
};

export { LangDropdown, VersionDropdown };
