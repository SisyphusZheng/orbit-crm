/**
 * 侧边栏「搜索」入口与 ⌘K 命令面板之间的轻量桥接。
 *
 * 命令面板是 dynamic import 的弹层组件，侧边栏不应为了打开它而把 cmdk
 * 拉进自己的 chunk；因此用一个自定义事件解耦，面板挂载后监听即可。
 */
export const OPEN_COMMAND_PALETTE_EVENT = 'orbit:open-command-palette';

export function requestOpenCommandPalette(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT));
}
