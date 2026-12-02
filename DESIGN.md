---
name: Orbit CRM
description: 面向销售团队的中文工作台，默认浅色，可切换深色。
colors:
  primary: '#244fa5'
  primary-foreground: '#ffffff'
  foreground: '#152741'
  muted-foreground: '#4b6077'
  background: '#f5f7fa'
  card: '#ffffff'
  border: '#d3dde7'
  input: '#afbdcb'
  ring: '#3363a9'
  secondary: '#e7edf4'
  accent: '#e4edf9'
  sidebar-accent: '#dce8fa'
  sidebar-accent-foreground: '#183e79'
  stage-ongoing: '#425a77'
  stage-won: '#14735b'
  destructive: '#a32b41'
typography:
  page-title:
    fontFamily: ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif
    fontSize: 1.875rem
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.025em
  control:
    fontFamily: ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif
    fontSize: 0.875rem
    fontWeight: 500
    lineHeight: 1.25rem
rounded:
  sm: 6px
  md: 8px
  xl: 14px
  pill: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.primary-foreground}'
    typography: '{typography.control}'
    rounded: '{rounded.md}'
    height: 2.25rem
  button-secondary:
    backgroundColor: '{colors.secondary}'
    textColor: '{colors.foreground}'
    typography: '{typography.control}'
    rounded: '{rounded.md}'
    height: 2.25rem
  button-outline:
    backgroundColor: '{colors.background}'
    textColor: '{colors.foreground}'
    typography: '{typography.control}'
    rounded: '{rounded.md}'
    height: 2.25rem
  button-ghost:
    backgroundColor: transparent
    textColor: '{colors.foreground}'
    typography: '{typography.control}'
    rounded: '{rounded.md}'
    height: 2.25rem
  button-link:
    backgroundColor: transparent
    textColor: '{colors.primary}'
    typography: '{typography.control}'
    rounded: '{rounded.md}'
    height: 2.25rem
  button-destructive:
    backgroundColor: '{colors.destructive}'
    textColor: '{colors.primary-foreground}'
    typography: '{typography.control}'
    rounded: '{rounded.md}'
    height: 2.25rem
  text-input:
    rounded: '{rounded.md}'
    height: 2.25rem
  nav-active:
    backgroundColor: '{colors.sidebar-accent}'
    textColor: '{colors.sidebar-accent-foreground}'
    rounded: '{rounded.sm}'
  stage-won:
    textColor: '{colors.stage-won}'
    rounded: '{rounded.pill}'
    height: 1.25rem
  card:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    rounded: '{rounded.xl}'
    padding: '{spacing.lg}'
---

# Orbit CRM

## Overview

**Creative North Star: "明亮的销售工作台"**

销售在同一工作区内查询客户、更新商机和处理回访。默认浅色用冷白画布衬托记录表，用墨蓝标题确定阅读起点。切换深色后，内容面板比外层画布更亮，当前导航和键盘焦点依然清晰。

**Key Characteristics:**

- 固定的桌面导航与独立滚动的内容区
- 带文字的阶段状态和对齐的业务数字
- 窄屏导航抽屉与分行的任务记录

## Colors

主操作使用钴蓝，文字与辅助说明分别使用墨蓝与蓝灰。白色面板与页面背景之间用细线分隔。当前导航有专用蓝色底和文字色。商机进行中用灰蓝，赢单用绿，输单沿用危险操作色。深色主题由根元素上的主题类切换同名变量，贯穿表格、标签、输入框和弹层。

**The Stage Label Rule.** 进行中、赢单和输单均显示状态文字；颜色用于辅助扫描。

## Typography

全站沿用系统无衬线字体，中文回退包括苹方、冬青黑体和微软雅黑。页标题使用半粗体和紧凑字距，从小屏的 30px 增至 640px 及以上的 36px。操作文字与页面说明使用 14px，状态标签使用 12px。管道总额在摘要中加大，金额和计数使用等宽数字。

## Layout

768px 起，左侧工作区导航宽 224px，右侧内容独立滚动。更窄时顶部显示品牌与菜单按钮，导航从左边展开。页标题与主要操作允许换行。公司和联系人沿用表格，商机按阶段横向排列；640px 以下，任务标题与更多操作保留在第一行，其余字段换行。仪表盘把管道与待办摘要置于业务名录和历史分布之前。

## Elevation & Depth

内容面板以底色和细边框分组。通用卡片有轻微阴影，登录卡片使用范围更大的柔和阴影。输入框获得键盘焦点时显示外环。启用减少动态效果时，动画和过渡缩短至 0.01ms。

## Shapes

导航项采用小圆角，按钮与输入框统一中等圆角，卡片和汇总区外框使用较大圆角。阶段标签使用胶囊形轮廓。表格用连续行与分隔线维持列对齐。

## Components

- **按钮**　默认主按钮高 36px。边框、次要、轻量和链接变体分别服务于取消、辅助操作、工具栏和跳转。危险操作使用专用色。
- **输入框**　单行字段与默认按钮等高。占位文字使用辅助色，键盘聚焦时边框变色，并出现 3px 外环。
- **阶段标签**　高度 20px，边框和底色取自同一阶段色。浅底将阶段色按 12% 混入面板色。
- **工作区导航**　图标与中文标签并排。搜索入口位于导航上方，主题切换位于账户区。
- **卡片与记录抽屉**　通用卡片内边距为 24px。记录详情在抽屉中打开，保留原列表上下文。
- **业务摘要**　相邻数据格共用边框，首格以当前导航的浅蓝底突出管道总额。小屏每行两格。

## Do's and Don'ts

### Do

- 用当前页底色和加粗文字标明所处位置。
- 用等宽数字对齐同组金额和数量。

### Don't

- 避免用孤立的彩点表达商机状态。
- 避免把默认主题的颜色值直接写入业务组件。
