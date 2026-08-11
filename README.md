# 岗位雷达 · BOSS 直聘版

一个本地优先、由用户确认的 AI 求职岗位匹配 Chrome 扩展。它根据多版本简历、项目经历和个人能力画像分析当前 BOSS 直聘岗位，给出本地匹配等级、证据化 AI 评分、差距建议、JD 术语解释和打招呼语。

> 不自动投递、不批量抓取、不自动发送消息。最终判断和发送动作始终由用户完成。

## 产品案例

[查看在线产品案例](https://job-radar-case-study.siu97997.chatgpt.site) · [播放 20 秒演示视频](docs/portfolio/job-radar-demo.mp4)

[![岗位雷达产品案例：让岗位判断有证据](docs/portfolio/case-study-cover.png)](https://job-radar-case-study.siu97997.chatgpt.site)

案例页展示了产品从关键词评分到证据化岗位决策的三次迭代。页面、视频和截图全部使用虚构岗位与脱敏资料。

![岗位雷达侧栏预览](docs/job-radar-overview.jpg)

_截图中的岗位、公司、简历和经历均为虚构示例数据。_

## 主要能力

- **多版本简历匹配**：自动选择与当前岗位最相关的简历版本。
- **经历证据检索**：从项目、实习和校园经历中挑选最相关的真实证据。
- **弹性初筛**：届别和 0–3 年经验不会被简单一刀切，明确硬性冲突会单独提示。
- **证据化 AI 评估**：逐条核对岗位要求，不用通用关键词直接推高分数。
- **差距与学习建议**：区分可短期学习、真实工作经验、学历专业限制和信息未知。
- **JD 术语解释**：解释岗位语境中的专业指标，并标注置信度。
- **公司速览**：优先读取招聘页面；页面不足时在 AI 评估中顺带补充基础公开常识并提示核实。
- **问候语生成**：生成克制、具体且不虚构经历的打招呼语，由用户复制后手动发送。
- **本地优先与缓存**：资料保存在浏览器本地；相同岗位和资料组合直接读取缓存。

## 工作方式

```mermaid
flowchart LR
    A[当前岗位 JD] --> B[本地硬性条件初筛]
    C[多版本简历] --> D[相关资料选择]
    E[经历库与能力画像] --> D
    B --> F[AI 逐条证据评估]
    D --> F
    F --> G[评分与投递建议]
    F --> H[差距和术语解释]
    F --> I[打招呼语]
    G --> J[用户自行决定]
    H --> J
    I --> J
```

## 安装

1. 在 [Releases](../../releases) 下载最新的 `job-radar-boss-v*.zip`。
2. 解压到固定文件夹，安装后不要移动或删除该文件夹。
3. 在 Chrome 地址栏打开 `chrome://extensions`。
4. 打开右上角“开发者模式”。
5. 点击“加载已解压的扩展程序”，选择解压后的文件夹。
6. 刷新已经打开的 BOSS 直聘页面。

完整设置过程见 [使用说明](使用说明.md)。

## AI 服务

扩展支持用户自行配置 DeepSeek 或 OpenAI API Key。仓库和安装包均不包含开发者 API Key。

- 只有主动点击“AI 生成 / 更新”或“生成智能评估 + 问候语”时才会调用在线模型。
- API Key 默认仅保存在当前浏览器会话；用户主动选择后才长期保存在扩展本地存储。
- 岗位分析仅发送当前 JD、能力画像、推荐简历及少量相关经历片段。

详细规则见 [隐私说明](PRIVACY.md)。

## 本地开发

```bash
npm ci
npm run check
npm test
```

随后在 `chrome://extensions` 中加载本仓库根目录即可。

## 技术实现

- Chrome Extension Manifest V3
- Chrome Side Panel API
- 原生 JavaScript / HTML / CSS
- 浏览器本地存储与会话存储
- DeepSeek Chat Completions API
- OpenAI Responses API
- Mammoth.js 与 PDF.js 本地解析文档
- Node.js 内置测试运行器

## 隐私与边界

- 不读取 BOSS 账号密码和 Cookie。
- 不保存上传文件副本，只保留本地解析后的文字。
- 不自动投递、不自动发送消息、不无人值守批量操作。
- 不承诺评分等同于招聘结果，AI 输出应由用户核对。
- 本项目为独立开源工具，与 BOSS 直聘及模型服务商无隶属或官方合作关系。

## License

[MIT](LICENSE)。第三方组件许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
