import { DownOutlined, UpOutlined } from '@ant-design/icons';
import { Button, Tag } from 'antd';
import { clsx } from 'clsx';
import React, { type FC, useMemo, useState } from 'react';
import useStyles from './index.style';

const { CheckableTag } = Tag;
interface TagSelectOptionProps {
  // 当前取值。
  value: string | number;
  // 附加样式。
  style?: React.CSSProperties;
  // 是否处于选中状态。
  checked?: boolean;
  // 取值变化通知。
  onChange?: (value: string | number, state: boolean) => void;
  // 组件承载的子内容。
  children?: React.ReactNode;
}

/**
 * 显示可选标签。
 * 把标签的选中状态和点击行为交给标签组件。
 */
const TagSelectOption: React.FC<TagSelectOptionProps> & {
  // 标识可选择的标签子项。
  isTagSelectOption: boolean;
} = ({ children, checked, onChange, value }) => (
  <CheckableTag
    checked={!!checked}
    key={value}
    onChange={(state) => onChange?.(value, state)}
  >
    {children}
  </CheckableTag>
);

TagSelectOption.isTagSelectOption = true;

type TagSelectOptionElement = React.ReactElement<
  TagSelectOptionProps,
  typeof TagSelectOption
>;

/**
 * 识别标签选项。
 * 检查子元素是否属于当前标签选择器。
 */
const isTagSelectOption = (node: TagSelectOptionElement) =>
  node?.type &&
  (node.type.isTagSelectOption || node.type.displayName === 'TagSelectOption');

interface TagSelectProps {
  // 取值变化通知。
  onChange?: (value: (string | number)[]) => void;
  // 是否允许展开更多选项。
  expandable?: boolean;
  // 当前取值。
  value?: (string | number)[];
  // 初始选中值。
  defaultValue?: (string | number)[];
  // 附加样式。
  style?: React.CSSProperties;
  // 是否隐藏全选入口。
  hideCheckAll?: boolean;
  // 标签操作文案。
  actionsText?: {
    // 展开按钮文案。
    expandText?: React.ReactNode;
    // 收起按钮文案。
    collapseText?: React.ReactNode;
    // 全选按钮文案。
    selectAllText?: React.ReactNode;
  };
  // 附加样式类。
  className?: string;
  // 选项子组件。
  Option?: TagSelectOptionProps;
  // 树节点的直接下级。
  children?: TagSelectOptionElement | TagSelectOptionElement[];
}

/**
 * 组织标签多选。
 * 管理选中集合、全选和展开状态。
 */
const TagSelect: FC<TagSelectProps> & {
  // 选项子组件。
  Option: typeof TagSelectOption;
} = (props) => {
  const { styles } = useStyles();
  const {
    children,
    hideCheckAll = false,
    className,
    style,
    expandable,
    actionsText = {},
  } = props;
  const [expand, setExpand] = useState<boolean>(false);

  const [innerValue, setInnerValue] = useState<(string | number)[]>(
    props.defaultValue || [],
  );
  const value = props.value ?? innerValue;

  /**
   * 更新选中标签。
   * 把新的值集合通知调用方。
   */
  const setValue = (nextValue: (string | number)[]) => {
    // 外部未控制取值时更新内部标签集合。
    if (props.value === undefined) {
      setInnerValue(() => nextValue);
    }
    props.onChange?.(nextValue);
  };

  // Memoize all tags to avoid recalculating on every render
  const allTags = useMemo(() => {
    const childrenArray = React.Children.toArray(
      children,
    ) as TagSelectOptionElement[];
    return childrenArray.reduce<(string | number)[]>((acc, child) => {
      // 只收集可选标签的值。
      if (isTagSelectOption(child)) acc.push(child.props.value);
      return acc;
    }, []);
  }, [children]);

  // Use Set for O(1) lookups
  const valueSet = useMemo(() => new Set(value || []), [value]);

  /**
   * 切换标签全选。
   * 在可选标签全集和清空选择之间切换。
   */
  const onSelectAll = (checked: boolean) => {
    setValue(checked ? [...allTags] : []);
  };

  /**
   * 更新单个标签。
   * 按勾选状态向当前集合增删对应值。
   */
  const handleTagChange = (tag: string | number, checked: boolean) => {
    const checkedTags = new Set(value || []);

    // 勾选标签时加入已选集合。
    if (checked) {
      checkedTags.add(tag);
    } else {
      checkedTags.delete(tag);
    }
    setValue([...checkedTags]);
  };
  const checkedAll = allTags.length === value?.length && allTags.length > 0;
  const {
    expandText = '展开',
    collapseText = '收起',
    selectAllText = '全部',
  } = actionsText;
  const cls = clsx(styles.tagSelect, className, {
    [styles.hasExpandTag]: expandable,
    [styles.expanded]: expand,
  });
  return (
    <div className={cls} style={style}>
      {hideCheckAll ? null : (
        <CheckableTag
          checked={checkedAll}
          key="tag-select-__all__"
          onChange={onSelectAll}
        >
          {selectAllText}
        </CheckableTag>
      )}
      {children &&
        React.Children.map(children, (child: TagSelectOptionElement) => {
          // 为标签选项注入选中状态和交互回调。
          if (isTagSelectOption(child)) {
            return React.cloneElement(child, {
              key: `tag-select-${child.props.value}`,
              value: child.props.value,
              checked: valueSet.has(child.props.value),
              onChange: handleTagChange,
            });
          }
          return child;
        })}
      {expandable && (
        <Button
          type="link"
          className={styles.trigger}
          onClick={() => setExpand((prev) => !prev)}
        >
          {expand ? (
            <>
              {collapseText} <UpOutlined />
            </>
          ) : (
            <>
              {expandText}
              <DownOutlined />
            </>
          )}
        </Button>
      )}
    </div>
  );
};
TagSelect.Option = TagSelectOption;
export default TagSelect;
