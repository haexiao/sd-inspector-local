# Stable Diffusion 法术解析 · 本地版

一个纯前端的 Stable Diffusion 出图信息查看器：把图片拖进浏览器，读出提示词、生成参数、模型和 LoRA，并把提示词按 SD 语法解析、逐段译成中文。

全部在本机浏览器里运行，不上传任何文件；支持离线，也可以自己改代码部署。

![界面预览](docs/preview.png)

## 这个项目和 spell.novelai.dev 的关系

[spell.novelai.dev](https://spell.novelai.dev/) 是 [Akegarasu/stable-diffusion-inspector](https://github.com/Akegarasu/stable-diffusion-inspector)（GPL-3.0）的线上部署。本仓库是它的本地改造版，保留了原项目的读取逻辑，重写了解析与展示层：

| | 原版 | 本版 |
| --- | --- | --- |
| 布局 | 单列，图片在上信息在下 | 左图右信息双栏，左栏固定 |
| 提示词 | 纯文本 | 语法树：括号权重连乘、LoRA/embedding 标签、逐段中文对照 |
| A1111 参数 | 一整行字符串 | 结构化卡片，按重要性排序 |
| ComfyUI | 只显示节点 JSON | 回溯连线取正负提示词、采样参数、模型链、资源清单 |
| 中文 | 无 | 5.7 万词条词典，标签级逐段翻译 |
| 部署 | 需要 web 服务 | 双击 `启动.bat`，零依赖本地服务 |

## 特性

- **三种格式**：A1111 / WebUI、ComfyUI、NovelAI，以及 safetensors / ckpt 模型文件
- **语法解析**：`(a:1.2)`、`[a]`、`{a}` 逐层连乘出真实权重；`<lora:name:0.8>`、`embedding:xxx`、`BREAK`、`|` 都有对应视觉
- **ComfyUI 图回溯**：还原 `JoinStringMulti` 拼串、`KSampler Config (rgthree)` 参数、`SamplerCustomAdvanced`（guider / noise / sigmas）、Qwen 编码器的正负字段、`ManualSigmas` 步数、LoRA 链
- **资源清单**：主模型 / VAE / CLIP / LoRA（含 strength_model·strength_clip）/ ControlNet / 放大模型，带来源节点号
- **中文对照**：每个标签英文在上、中文紧贴其下，也可一键隐藏
- **离线可用**：无 CDN、无外部请求，词典随仓库自带

## 快速开始

需要 Node.js 18+（只用来起本地静态服务，解析全部在浏览器里）。

```bash
# 1. 安装依赖并构建（首次）
npm install
npm run build

# 2. 启动（Windows 直接双击 启动.bat 也行）
npm run serve        # http://127.0.0.1:8977/
```

开发模式（改 `src/` 实时生效）：

```bash
npm run dev
```

`启动.bat` 的行为：缺 `dist/` 会自动装依赖并构建，然后前台起服务并打开浏览器；**关掉这个窗口服务就停、端口自动释放**。端口被别的程序占用会自动顺延，重复启动会提示已在运行。

## 支持的文件

| 文件 | 读什么 |
| --- | --- |
| PNG | `tEXt` / `iTXt`：`parameters`、`prompt` / `workflow`、`Description` / `Comment` / `Software`；都没有时尝试 Alpha 通道 LSB 隐写（stealth pnginfo，gzip JSON） |
| JPEG / WebP / AVIF | EXIF `UserComment` |
| safetensors | 头部 JSON 的 `__metadata__`（kohya `ss_*`、`modelspec.*`），并按 tensor 签名判断模型类型 |
| ckpt / pt / bin | 前 50KB 特征串比对 |

读不到元数据时会明确提示：多数情况是图片被二次压缩、转发或截图，元数据已丢失。

## 解析能力说明

### 提示词语法

- `( )` ×1.1、`[ ]` ×0.91、`{ }` ×1.05，组尾 `:1.3` 覆盖默认值
- 嵌套连乘：`((detailed eyes:1.3))` 显示累计 ×1.43
- `<lora:name:w>` / `<lyco:>` / `<hypernet:>` / `<embedding:>` 渲染为标签胶囊
- `BREAK` / `ADDCOMM` / `ADDROW` / `AND` 关键字徽章，`\|` 交替高亮
- 转义 `\(` `\[` 不参与配对
- 权重 > 1 偏暖色、< 1 偏冷色

### ComfyUI 工作流

真实工作流里字段几乎都是连线而非字面量，解析做了这些处理：

- 文本：`CLIPTextEncode.text ← JoinStringMulti(string_1..n, delimiter) ← PrimitiveStringMultiline.value`
- 参数：`steps ← [id, slot]` 指向 `KSampler Config (rgthree)`，按同名 / 别名（`steps_total`）/ 输出槽位表求值
- 高级采样器：`SamplerCustomAdvanced` 的条件走 `guider`、种子走 `noise`、步数走 `sigmas`
- 编码器变体：`TextEncodeQwenImage21` 这类把正负放在同一节点，读 `negative_prompt` 区分
- 模型链：沿 `model` 连线回溯，可穿过 LoRA、cache、VAE 等中间节点

### 中文对照

- 词典约 5.7 万词条：danbooru 标签按使用量取前 5 万 + 1.2 万别名 + 人工补充的常见短语
- 键做归一化：小写、`-`/`_` 视作空格，`long_hair` 与 `long hair` 命中同一条
- 每段先剥掉括号与权重再查表；整段查不到时按词拼装
- 查不到的段只显示英文，不重复原文；卡片头部显示命中统计

## 目录

```
├─ src/
│  ├─ components/Root.vue       界面与文件分流
│  ├─ prompt/parse.ts           语法树、参数切分、ComfyUI 图解析、翻译
│  ├─ prompt/PromptZh.vue       逐段中英对照渲染
│  ├─ prompt/PromptNodes.vue    带权重的提示词渲染
│  ├─ prompt/ParamsGrid.vue     参数网格
│  ├─ prompt/ComfyNodes.vue     节点列表
│  └─ utils.ts                  隐写读取、safetensors 头部
├─ public/tagdict.json          中文词典（首次使用时加载）
├─ serve.mjs                    零依赖静态服务
├─ 启动.bat                     Windows 一键启动
└─ _dev/                        开发工具（调试页、夹具生成、词典构建）
```

自检与维护命令：

```bash
node _dev/test-parse-smoke.mjs      # 造一张带参数的 PNG，跑一遍解析链路
node _dev/tools/make-fixtures.mjs   # 生成 A1111 / ComfyUI / NAI 测试夹具
node _dev/tools/build-tagdict.mjs   # 重新生成 public/tagdict.json
npm run dev                         # 之后访问 /_dev/harness.html?fixture=comfy
```

## 已知限制

1. 只做单张解析，没有批量列表 / 导出 / 检索。
2. 中文词典覆盖标签，整句英文描述（自由文本提示词）不会被翻译。
3. 组合型短语（颜色 + 名词）依赖词表，未做语法组合。
4. 超大图（5 MB 以上）首次解码略慢，无缩略图缓存。
5. 元数据可被抹除：截图、二次压缩、部分社交平台转存后无法恢复。

## 许可与致谢

- 本项目基于 [Akegarasu/stable-diffusion-inspector](https://github.com/Akegarasu/stable-diffusion-inspector)（作者 Akegarasu / 秋葉aaaki）改造，遵循 **GPL-3.0**，见 [LICENSE](LICENSE)。
- 中文词典数据来自 [GuWuW/danbooru-dict](https://github.com/GuWuW/danbooru-dict) 的 danbooru 标签中英对照表，另有人工补充。
- 依赖：Vue 3、Vite、Element Plus、png-chunks-extract、png-chunk-text、ExifReader、pretty-bytes、vue-json-viewer。
