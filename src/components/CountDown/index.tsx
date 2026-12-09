import React, { useEffect, useRef, useState } from 'react';

export interface CountDownProps {
  // 内容格式化方式。
  format?: (time: number) => React.ReactNode;
  // 倒计时结束的日期或时间值。
  target: Date | number | string;
  // 倒计时结束通知。
  onEnd?: () => void;
  // 附加样式。
  style?: React.CSSProperties;
  // 附加样式类。
  className?: string;
}

/**
 * 补齐时间位数。
 * 为不足两位的时间数字补前导零。
 */
const fixedZero = (val: number) => (val < 10 ? `0${val}` : `${val}`);

/**
 * 计算剩余时间。
 * 用倒计时目标与当前时间求差。
 */
const computeLastTime = (target: CountDownProps['target']): number => {
  let targetTime = 0;

  // 将日期目标转换为毫秒时间戳。
  if (Object.prototype.toString.call(target) === '[object Date]') {
    targetTime = (target as Date).getTime();
  } else {
    targetTime = new Date(target as number | string).getTime();
  }
  const diff = targetTime - Date.now();
  return diff < 0 ? 0 : diff;
};

/**
 * 格式化倒计时。
 * 把剩余毫秒换算成时、分、秒。
 */
const defaultFormat = (time: number): React.ReactNode => {
  const hours = 60 * 60 * 1000;
  const minutes = 60 * 1000;
  const h = Math.floor(time / hours);
  const m = Math.floor((time - h * hours) / minutes);
  const s = Math.floor((time - h * hours - m * minutes) / 1000);
  return (
    <span>
      {fixedZero(h)}:{fixedZero(m)}:{fixedZero(s)}
    </span>
  );
};

const INTERVAL = 1000;

/**
 * 倒计时组件，支持自定义格式。
 * 根据目标时间更新剩余值并在结束时通知调用方。
 */
const CountDown: React.FC<CountDownProps> = ({
  target,
  format = defaultFormat,
  onEnd,
  ...rest
}) => {
  const [lastTime, setLastTime] = useState<number>(() =>
    computeLastTime(target),
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  useEffect(() => {
    setLastTime(computeLastTime(target));
  }, [target]);

  useEffect(() => {
    /**
     * 推进倒计时。
     * 在每次计时回调中重算剩余时间。
     */
    const tick = () => {
      timerRef.current = setTimeout(() => {
        setLastTime((prev) => {
          // 不足一个计时间隔时触发结束回调。
          if (prev < INTERVAL) {
            onEndRef.current?.();
            return 0;
          }
          tick();
          return prev - INTERVAL;
        });
      }, INTERVAL);
    };
    tick();
    return () => {
      // 卸载时释放倒计时任务。
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return <span {...rest}>{format(lastTime)}</span>;
};

export default CountDown;
