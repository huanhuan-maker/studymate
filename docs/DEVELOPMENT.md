# 开发与发布

## 本机准备

1. 安装 Node.js 22 和 Python 3.10 以上版本。
2. 克隆本仓库并进入根目录。
3. 运行 npm ci 安装固定版本测试依赖。
4. 运行 npm test 执行单元测试。
5. 运行 npx playwright-core install chromium 安装测试浏览器。
6. 运行 npm run test:browser 执行浏览器集成测试。
7. 运行 python scripts/package.py 生成 dist 下的 ZIP。

已安装兼容 Chromium 时，可通过环境变量 STUDYMATE_BROWSER 指定浏览器可执行文件。测试使用独立临时用户目录，不读日常浏览器的账号、Cookie 或 API 配置。

## 目录

| 目录或文件 | 用途 |
|---|---|
| extension/background.js | 标签页会话、跨框架状态、串行 API 请求、停止与取消 |
| extension/course-core.js | 可独立测试的状态判定 |
| extension/adapters.js | 页面题目、选项、编辑器、弹题和章节控件适配 |
| extension/editor.js | 与 MAIN 世界现有富文本编辑器通信并校验同步 |
| extension/runner.js | 各框架视频和题目执行 |
| extension/ui.js | 独立侧栏 |
| extension/solver.js | API 请求、超时重试、答案解析 |
| extension/context-chat | 题号引用、草稿、图片粘贴、文本粘贴 |
| extension/api-settings | 配置与存储 |
| extension/study-tools | 视频复习、文档、聊天记录 |
| tests | 单元测试和真实 Chromium 集成测试 |

新增平台适配时，先记录脱敏页面结构，再增加 DOM 适配和可重复的测试用例。不要把账号、课程身份参数、原厂私有 API 或第三方打包程序提交到仓库。

## 版本发布

1. 修改代码，并更新 manifest.json 与 package.json 中的版本。
2. 更新 README、测试记录、隐私声明及权限说明。
3. 运行单元测试和浏览器测试。
4. 运行打包脚本并检查 ZIP。
5. 提交代码，推送 main。
6. 为待发布提交添加 v版本号 标签并推送。
7. GitHub Actions 会运行检查，成功后上传预览版 ZIP。
8. 检查 Actions 和 Release 实际状态。

标签发布只生成 GitHub 预览版，不会自动上架浏览器商店。不要将未通过测试的包改称稳定版。

## 商店提交

1. 完成真实课程验收，并在 TESTING.md 记录范围、日期和结果。
2. 登录微软 Partner Center 或 Chrome Web Store 开发者后台。
3. 按后台要求完成开发者注册和身份信息。
4. 创建新产品，填写知伴名称、简介、图标及真实功能说明。
5. 上传打包脚本生成的 ZIP。
6. 提供可访问的隐私政策 URL、权限用途、测试步骤和产品截图。
7. 确认商店条款及需要由账号持有人决定的事项后提交审核。
8. 审核通过后将商店安装链接添加到 README。
9. 更新时提升版本并重新提交商店审核。

普通用户免开发者模式安装、自动更新由商店分发实现。GitHub 的自动构建不等于商店自动发布。

## 预览和商店候选包

运行 python scripts/preview.py 生成独立 HTML 演示。运行 node tests/preview.cjs 在 Chromium 核对四套界面并生成 1280 × 800 演示截图。运行 python scripts/package.py --target=store 生成 dist/store 下的商店候选包，排除开发人员模式说明。预览版工作流不会提交商店。
