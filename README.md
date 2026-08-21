# @dsh-external/dsh-diff-review

Codex 风格的文件改动审阅插件。

## 功能

### 1. 对话内：每轮文件改动摘要

每一轮对话结束后，在消息下方自动渲染「文件改动」卡片：

- 本轮修改的文件明细
- 每文件 `+N −M` 行数增减
- 点击文件在侧边栏打开完整 diff（复用 `dsh-better-sidebar` 内置 diff 视图）

### 2. 侧边栏：「审阅」tab

通过 `dsh-better-sidebar` 的公开 service（`ctx.betterSidebar.registerTab`）在现有侧边栏注册一个 **审阅** tab：

- 列出当前会话所有轮次的文件改动
- 点击文件打开内置 diff tab（`openTab({ type: 'diff', diff: { kind: 'worktree', path } })`）

### 数据来源

Host 侧监听 `session/event` 追加流，跟踪 `edit` / `write` / `str_replace_editor` 工具调用：

- 在工具执行前读取文件旧内容
- 根据工具参数计算新内容
- 使用 `diff` 生成 unified diff 与 +/− 行数
- 按 session + turn 聚合并通过 `/api/dsh-diff-review/*` 提供给浏览器半区

不依赖 git：无 git 仓库的工作区也能看到 agent 的文件改动轨迹。

## 结构

```
src/index.ts                    host half：事件跟踪 + diff 计算 + HTTP API
src/client/index.ts             browser half：turnTail 槽位 + 侧边栏 tab 注册
src/client/TurnDiffCard.tsx     对话内每轮改动卡片
src/client/ReviewSidebarTab.tsx 侧边栏审阅 tab
src/client/types.ts             wire 类型与 API 访问
scripts/build.sh                自包含构建
cordis.patch.yml                bundle 层插入插件行
```

## 开发

```bash
npm run build          # tsc host + tsdown client → lib/
npm run typecheck      # host 类型检查
```

## 注入

```bash
dev_inject_plugin /path/to/dsh_diff_review
```

或加入 profile：

```json
{
  "dependencies": {
    "@dsh-external/dsh-diff-review": "link:/path/to/dsh_diff_review"
  },
  "dsh": {
    "profile": {
      "bundles": ["@dsh-external/dsh-diff-review"]
    }
  }
}
```

## License

BSD-3-Clause
