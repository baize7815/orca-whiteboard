# AI 白板（实验版）

Orca 的 Excalidraw 白板，加入可保存的 AI 对话。画布可把消息交给 Orca 工作区中的终端智能体，也可选择“只留言”，之后由原生对话中的智能体读取。

## 安装

Windows、Orca 1.4.308、Node.js 18 或更高版本；完整功能还需要白板 Skill。**当前版本尚不能从 GitHub 安装**：Orca 把 `orca-whiteboard` 识别为官方保留名称并拒绝第三方安装。社区目录是否收录也尚未确认；不要尝试绕过 Orca 的拒绝。

本机已有的开发版经过用户批准后可用于测试。该插件是可信 worker，可以在电脑上以当前用户身份运行代码、启动智能体并向终端发送输入。不要在不信任代码时批准。

把仓库里的 `skills/whiteboard` 文件夹复制到 `%USERPROFILE%\.agents\skills\whiteboard`；Codex 也可复制到 `%USERPROFILE%\.codex\skills\whiteboard`。打开 Orca 的 Settings → Editor → Auto Save Files，延迟设为 1 秒。原有 Excalidraw 插件可能争用同一文件类型，启用本插件后可在插件设置中禁用原插件。

## 使用与限制

- `.excalidraw` 中点右上角 🤖 AI；可选择已有终端智能体、新建终端智能体，或只留言。原生 Orca 对话不能接收白板主动推送，需让智能体读取白板。
- 选中图形后可尝试右键“发送给 AI”、Ctrl+Enter 或浮动按钮；消息会记录选中元素的 ID。
- 让支持该 Skill 的智能体“开个白板”，它可通过 `board.mjs new <路径> --open` 创建和打开，然后用 `apply` 和 `say` 协作。
- 白板与对话消息保存在 `.excalidraw` 文件中，请勿在不可信或不希望共享的文件中放敏感信息。外部编辑与画布未保存修改按元素合并；双方同时修改同一元素时画布侧优先。并发写入无法保证绝对不丢失，应保存备份并检查合并结果。
- 智能体忙碌时的待发队列仅在 worker 内存中，插件重启后须重新发送；等待人工输入或阻塞的终端不会被自动输入。消息发送成功代表终端接受输入，不代表智能体已执行。
- 对话与命令行操作仅支持 JSON 格式的 `.excalidraw`；`.excalidraw.svg` 与 `.excalidraw.png` 可按原插件方式编辑，但没有 AI 对话。使用前请保存文件。
- 这是实验版：真实界面、权限和并发行为请在测试文件上先验证。独立元素推断连线的移动、删除不保证自动联动。

## 构建

`build/` 保存源代码、锁文件和测试。安装依赖前应在单独的构建目录工作，避免将 `node_modules` 放进 Orca 要加载的插件目录。原项目打包配方以构建目录的父目录为插件输出目录；`node build.mjs` 打包并运行测试。

## 来源和许可证

本项目 fork 自 [Orca Excalidraw 插件](https://github.com/stablyai/orca-plugins/tree/main/plugins/excalidraw)，最初编辑器由 Roughriver74 贡献。保留原项目 MIT [LICENSE](LICENSE)，依赖和字体许可见 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)。
