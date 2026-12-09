import * as AntIcons from '@ant-design/icons';
import { Button, Input, Popover, Space } from 'antd';
import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import iconNames from './icons';
import styles from './index.module.css';

/**
 * 转换图标组件名。
 * 去掉主题后缀并将分隔词拼成线框图标名称。
 */
const toComponentName = (name: string) =>
  `${name
    .split('-')
    .map((s) => (s.length ? s[0].toUpperCase() + s.slice(1) : s))
    .join('')}Outlined`;

/**
 * 解析图标名称。
 * 按名称在图标库中查找可渲染的组件。
 */
const resolveIcon = (
  name: string,
): React.ComponentType<Record<string, unknown>> | null => {
  const componentName = toComponentName(name);
  const lib = AntIcons as unknown as Record<
    string,
    React.ComponentType<Record<string, unknown>>
  >;
  return lib[componentName] ?? null;
};

export interface IconSelectProps {
  // 当前取值。
  value?: string;
  // 取值变化通知。
  onChange?: (value: string) => void;
  // 展示宽度。
  width?: number | string;
  // 记录标识。
  id?: string;
  // 是否禁止交互。
  disabled?: boolean;
}

/**
 * 图标选择器：从 ./icons 中的白名单解析对应的 antd Outlined 图标。
 * 将名称输入和图标面板的选择同步给表单。
 */
const IconSelect: React.FC<IconSelectProps> = ({
  value: controlled,
  onChange,
  width,
  id,
  disabled = false,
}) => {
  const anchorRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [panelWidth, setPanelWidth] = useState<number>();

  /**
   * 测量图标选择框。
   * 让下拉面板宽度跟随输入区域。
   */
  const measure = useCallback(() => {
    const nextWidth = anchorRef.current?.getBoundingClientRect().width;

    // 只采用有效的输入框宽度。
    if (nextWidth && nextWidth > 0) setPanelWidth(nextWidth);
  }, []);
  useEffect(() => {
    // 禁用后同步关闭图标面板。
    if (disabled) setOpen(false);
  }, [disabled]);
  useLayoutEffect(() => {
    measure();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(measure);

    // 跟随输入区域尺寸变化更新面板宽度。
    if (anchorRef.current) observer?.observe(anchorRef.current);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);
  const [innerValue, setInnerValue] = useState<string>(controlled ?? '');
  const value = controlled ?? innerValue;

  /**
   * 同步图标取值。
   * 把当前选择交给上层表单。
   */
  const handleChange = useCallback(
    (next: string) => {
      // 非受控模式才保存内部取值。
      if (controlled === undefined) setInnerValue(next);
      onChange?.(next);
    },
    [controlled, onChange],
  );

  const resolvedActive = useMemo(
    () => (value ? resolveIcon(value) : null),
    [value],
  );

  /**
   * 处理图标框按键。
   * 根据按键控制图标面板交互。
   */
  const handleKeyDown: React.KeyboardEventHandler<HTMLElement> = (event) => {
    // 按退出键时只关闭当前面板。
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      anchorRef.current
        ?.querySelector<HTMLButtonElement>('button[aria-controls]')
        ?.focus();
    }
  };
  const iconBox = (
    <fieldset
      id={panelId}
      aria-label="图标面板"
      className={styles.iconInner}
      onKeyDown={handleKeyDown}
    >
      <div className={styles.iconList}>
        {iconNames.map((name) => {
          const Icon = resolveIcon(name);

          // 跳过无法匹配组件的图标。
          if (!Icon) return null;
          return (
            <Button
              key={name}
              icon={<Icon />}
              aria-label={name}
              disabled={disabled}
              type={value === name ? 'primary' : 'default'}
              onClick={() => {
                // 禁用时不接受新的选择。
                if (!disabled) {
                  handleChange(name);
                  setOpen(false);
                }
              }}
            />
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <div
      ref={anchorRef}
      className={styles.iconSelect}
      style={{ width: width ?? '100%' }}
    >
      <Space.Compact block>
        <Input
          id={id}
          disabled={disabled}
          placeholder="请选择图标"
          value={value}
          readOnly
        />
        <Popover
          content={iconBox}
          trigger="click"
          placement="bottomRight"
          open={open && !disabled}
          onOpenChange={(next) => {
            // 仅允许可用的输入框切换面板。
            if (!disabled) {
              measure();
              setOpen(next);
            }
          }}
          styles={{ root: { width: panelWidth, boxSizing: 'border-box' } }}
        >
          <Button
            aria-label="选择图标"
            aria-expanded={open && !disabled}
            aria-controls={panelId}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            icon={
              resolvedActive ? (
                React.createElement(resolvedActive)
              ) : (
                <AntIcons.AppstoreOutlined />
              )
            }
          />
        </Popover>
      </Space.Compact>
    </div>
  );
};

export default IconSelect;
