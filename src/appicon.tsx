import {
  BarsOutlined,
  FileFilled,
  FlagFilled,
  FormOutlined,
  HomeFilled,
  ProfileFilled,
  RadarChartOutlined,
  RocketFilled,
  SettingFilled,
  SolutionOutlined,
  UsergroupAddOutlined,
} from '@ant-design/icons';
import React from 'react';
import { outlinedIcon } from './components/IconSelect/outlinedIcon';

/**
 * 菜单图标映射：后端返回的 icon 字段（字符串）会映射到这里的 React 节点
 * loopMenuItem(menus, IconMap) 会用到这张表
 */
const staticIconMap: Record<string, React.ReactNode> = {
  form: <FormOutlined />,
  file: <FileFilled />,
  home: <HomeFilled />,
  flag: <FlagFilled />,
  bars: <BarsOutlined />,
  rocket: <RocketFilled />,
  setting: <SettingFilled />,
  profile: <ProfileFilled />,
  solution: <SolutionOutlined />,
  'radar-chart': <RadarChartOutlined />,
  'usergroup-add': <UsergroupAddOutlined />,
};

/**
 * 转换图标组件名。
 * 去掉主题后缀并将分隔词拼成线框图标名称。
 */
const toComponentName = (name: string) =>
  `${name
    .replace(/(Outlined|Filled|TwoTone)$/u, '')
    .replace(/[_\s]+/gu, '-')
    .split('-')
    .map((item) => (item ? item[0].toUpperCase() + item.slice(1) : item))
    .join('')}Outlined`;

const IconMap = new Proxy(staticIconMap, {
  /**
   * 读取菜单图标。
   * 优先使用静态映射，再按组件名查找图标库。
   */
  get(target, prop) {
    // 框架探测的符号属性不参与菜单图标转换。
    if (typeof prop !== 'string') return undefined;
    // 优先返回预设图标。
    if (Object.hasOwn(target, prop)) return target[prop];
    return outlinedIcon(toComponentName(prop));
  },
}) as Record<string, React.ReactNode>;

export default IconMap;
