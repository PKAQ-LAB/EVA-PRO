import React, { useEffect, useRef } from 'react';
import PatternLock from './PatternLock';
import './index.module.css';

export interface LockProps {
  /** 期望被解锁的 pattern 字符串 */
  lock?: string;
  /** 用户匹配 / 失败回调 */
  onChange?: (matched: boolean) => void;
}

/**
 * 手势密码锁，封装 vendor PatternLock.js（MIT, Sudhanshu Yadav / Nimiq Foundation）。
 * 将手势绘制绑定到当前挂载的容器。
 */
const Lock: React.FC<LockProps> = ({ lock, onChange }) => {
  const holderRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<InstanceType<typeof PatternLock> | null>(null);

  useEffect(() => {
    // 容器尚未挂载时不创建图案锁。
    if (!holderRef.current) return;
    const inst = new PatternLock(holderRef.current, { enableSetPattern: true });
    instanceRef.current = inst;

    // 已提供图案时启用匹配校验。
    if (lock) {
      inst.checkForPattern(
        lock,
        () => onChange?.(true),
        () => onChange?.(false),
      );
    }
    return () => {
      instanceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // 将更新后的图案同步到现有实例。
    if (instanceRef.current && lock) instanceRef.current.setPattern(lock);
  }, [lock]);

  return <div ref={holderRef} />;
};

export default Lock;
