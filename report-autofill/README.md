# ReportAutoFill · 离线多部门报告自动填充引擎

专为**企业内网锁死 / 仅开放 VSCode / 禁止数据上传云端**办公场景打造的纯单文件离线 HTML 报告合成工具（`Network = 0`，MIT 开源）。

## 核心特性

1. **纯单文件离线直用（`Network = 0`）**
   - 零外部 CDN、零第三方字体、零统计脚本、零 `<input type="file">` 弹窗阻塞。
   - 右上角提供 **「下载单文件离线版 (index.html)」**，支持直接用 VSCode Live Preview 或浏览器 `file://` 打开使用。
2. **双语法占位符引擎（`{{field}}` + `[字段]`）**
   - 自动识别 `{{字段}}` 与 `[字段]`，不误伤 Markdown `[ ]` / `[x]` 复选框及 `[文本](url)` 超链接。
   - 实时标红缺失字段，确保汇报口径零遗漏。
3. **4 套多部门开箱预设 + 4 种批量数据源**
   - 预设模板：`部门周报`、`月度经营汇总`、`财务报销核对`、`项目复盘`。
   - 数据导入：支持 **Excel TSV 粘贴**、**CSV**、**JSON**、**Key: Value 键值块**（`---` 分隔多部门）。
4. **样例 + 空白模板 → AI 结构化提取 Prompt 生成器**
   - 把空白模板字段、历史成品样例与零散会议记录一键合成为结构化 Prompt，粘贴到 VSCode Copilot 或内网本地大模型即可输出可导入的 JSON。
5. **批量导出与打印 PDF**
   - 一键复制 Markdown、导出批量 `.md`、导出自带 `@media print` 分页的可打印 `.html`，或直接调用浏览器打印另存为 PDF。

## 本地运行与测试

```bash
node report-autofill/tests/autofill.test.mjs
```

## 企业多部门模板定制

如需根据贵司现成 Word / Excel / 飞书多维表样式定制专属离线填充模板（`¥199–¥500 / 套`，24 小时出可运行原型）：
- 联系邮箱：`zid.liu11@gmail.com`

## 开源协议

[MIT License](./LICENSE)
