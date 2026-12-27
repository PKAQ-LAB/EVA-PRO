// 普通操作、保存、编辑、删除、查询，以及登录和退出的成功码。
const successCodes = new Set([
  '0000',
  '0001',
  '0003',
  '0005',
  '0x00100-00001',
  '0x00100-00002',
  '0x00100-00003',
  '0x00100-00004',
  '0x00100-00005',
  '0x00203-00001',
  '0x00203-00002',
  '0x00203-00003',
]);

/**
 * 判断服务端业务结果。
 * 仅在省略成功标志时按新旧成功码识别，明确失败不得由业务码覆盖。
 */
export function responseSucceeded(success?: boolean, code?: string) {
  return (
    success === true || (success === undefined && successCodes.has(code ?? ''))
  );
}

// 只有登录过期可进入共享凭据复核，锁定与强制下线不在其中。
export const loginExpiredCode = '0x00200-00005';
export const loginExpiredCodes = new Set(['0x000-00005', loginExpiredCode]);

// 字典来源失效、权限不足及资源拒绝，均不得继续显示原有快照。
export const dictionaryDeniedCodes = new Set([
  '0x0000-10002',
  '0x000-00006',
  '0x000-00024',
  '0x00303-00002',
  '0x00200-00006',
  '0x00200-00012',
]);
