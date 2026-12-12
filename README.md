# 栖麓（Qilu）v1.0.1

栖麓是一款面向高校学生的本地优先（Local-First）Android 校园效率应用，首发适配湖南师范大学。界面采用「岳麓松绿」配色，日常事项、课表和账本可以离线使用。无广告，无需注册栖麓账号。核心记录保存在本机，应用没有自建云端同步服务。

**首次使用**　先新建一条有提醒的事项，再导入课表并核对学期起始日。需要实时查询时，到「我的」登录相应平台。夙烟默认离线，离线功能无需 API Key。

## 功能指南

夙烟默认离线。在「夙烟 → 联网设置」二选一，填入自己申请的密钥或令牌。测试成功后，Android 使用系统密钥库和 AES-GCM 加密保存在本机。移除密钥即可恢复离线。

- **DeepSeek 官方接口** 使用 `api.deepseek.com/chat/completions` · `deepseek-flash`。Android 联网识别 Word 时上传文档。
- **湖南师大开物接口** 使用 `models.hunnu.edu.cn/standard/v1/chat/completions` · `deepseek-v4.1-flash`。事项和课表导入先在本机读取 `.docx`，仅发送提取的正文和识别所需信息。旧版 `.doc` 请先另存为 `.docx`。


### 事项与学习

- 为分组设置颜色和重要性，用字号突出重点。「临期事项」按紧迫程度整理近两天的任务和逾期项。勾选完成后同步取消对应闹铃，恢复未完成时重新安排有效提醒。删除前在居中弹窗确认。
- 从文字、截图或文件导入，逐项核对识别结果再保存。在「学习进度」拆分计划并按日打卡。
- 「夙烟」支持应用内互动和可拖动的 Android 悬浮伙伴。离线可查询记录、生成操作建议。配置联网接口后可用自然语言整理事项、解析课表和识别快递截图。批量删除每次至多 100 项，先勾选确认，误删后可一键撤销。

### 课表与调课

「按天查看」提供七日选择条和左右滑动。「全部课程」可按星期筛选。同一门课在同日同节次的间断周次可合为一张卡，编辑时保留多个周段。

在教务手机版切换到目标周，再点「读本周」。先检查日期和异动，再确认替换该周。也可用系统浏览器下载 Excel 后导入。解析器按 13 节制识别上课时间，避免跨午休、晚休误合并。名称、教师或地点不同的课程请人工核对。

### 校园生活

| 入口 | 可执行的操作 |
| --- | --- |
| 待取快递 | 一键合并菜鸟全站与校园站结果，授权后可从本机短信提取取件信息。「查待收货」提供淘宝、拼多多、京东三个等宽标签，逐页读取，顶部反馈进度，单批最多 20 页。「多多驿站」直接尝试打开拼多多 App。可粘贴短信、导入截图或手动添加，保留驿站地址并区分取件码与运单后五位。 |
| 查件亮码 | 在应用内展示淘宝／菜鸟和京东动态二维码，拼多多身份码跳转原应用。提供含得物在内的六个平台快捷入口。 |
| 已取历史 | 支持单条删除和清空，超过七天自动清理。刚标记已取时可以撤销。 |
| 空闲教室 | 联网查询教务空闲情况，按 13 个节次展示占用条。 |
| U净洗衣 | 收藏常用机器，查看附近楼层空位，跳转支付宝或 U净完成支付。满员时可启用低频盯店提醒，洗完用倒计时闹铃提醒。 |
| 宿舍电费 | 查询师大门户余量和用量，查看近 7、14、30 天消费曲线，按日均估算剩余天数，设置低余额提醒。 |
| 成绩、考试与场馆 | 查看成绩与 GPA 汇总，把考试安排转为日程并查看倒计时。通过学校官方入口预约场馆，再登记时段设置到场提醒。 |

### 记账、账号与备份

按月查看收入、支出与结余，自定义收支分类。支付宝、微信和银行账单可通过用户导出的表格批量导入，确认列映射和重复项后再入账。

「我的」集中管理淘宝／菜鸟、拼多多、京东、U净和师大教务登录状态。退出时按相关域清理会话。桌面可添加「今日课表与待办」小组件。按需开启通知、精确闹铃、短信、定位与悬浮权限，系统省电策略可能影响后台提醒。

换机或更换签名前先导出本地 JSON 备份。恢复后核对事项、课表和账本，并按需重新登录。备份覆盖支持的数据模块，排除账号 Cookie 和 API 密钥。自由文本和账单仍可能含个人信息，请妥善保管备份。

## 技术栈

| 层 | 实现 |
| --- | --- |
| Android | 纯 Java，最低 API 26，编译与目标 API 35。通过 PowerShell 调用 Android SDK，无 Gradle 和重型原生 SDK。 |
| 混合界面 | 系统 WebView、HTTPS 本地资源白名单、AndroidInbox JSBridge、PortalBar 原生顶栏、AppWidgetProvider、AlarmManager。 |
| 前端 | 无框架 JavaScript（使用 ES2020 等现代语法）、HTML 和 CSS。Tesseract.js 与内嵌中英文 OCR 数据、SheetJS、DOCX 解析、jsQR 识别和 qrcode.js 生成。 |
| 联网扩展 | 默认离线。「夙烟 → 联网设置」可选 DeepSeek 官方接口或湖南师大开物接口，均使用兼容 OpenAI 的 Chat Completions 格式。Android 加密保存用户自行申请的凭据。桌面 Node 服务和 Android 原生连接共用 assistant-core.js 中的解析与校验逻辑。 |
| 验证 | Node 内置 node:test 共 200 项，Java 测试 20 类，Python + Playwright 四宽度 Chrome 布局与主题色审计，APK 签名、资源、DEX 和隐私核验。 |

## 工作原理

~~~mermaid
flowchart LR
  Desktop[桌面浏览器] <--> Node[本机 Node 服务]
  Node --> AI[可选 DeepSeek 或开物]
  UI[WebView 本地前端] <--> State[(本机业务数据)]
  UI <--> Bridge[AndroidInbox]
  Bridge <--> Java[原生服务]
  Java --> Alarm[系统闹铃]
  Java --> Widget[桌面小组件]
  Java <--> Portal[独立官方门户 WebView]
  Java <--> Client[教务与生活服务客户端]
  Java --> AI
  UI -.共享前端代码.-> Desktop
~~~

1. **同一份界面**。桌面服务从本机提供静态资源。Android 由 MainActivity 的 `shouldInterceptRequest` 将 `https://inbox.suyan.local/` 映射到 APK 内资源，检查来源和文件名白名单，并设置内容安全策略。这里自行实现了与 WebViewAssetLoader 类似的映射，未引入 AndroidX 的加载器。两端各自保存数据。
2. **构建与签名**。`aapt2` 编译、链接资源并生成 R 类，`javac` 编译生产源码，`d8` 生成 DEX。脚本写入 HTML 和 31 个本地资源，用 `zipalign` 对齐，最后用 `apksigner` 签名并验证。测试类与 org.json 测试桩在独立目录编译。
3. **门户隔离**。业务桥只注入本地主界面。教务和电商使用专门的门户视图。电商门户校验 HTTPS、默认端口或 443、主机与允许的域名边界，外跳检查用户手势和协议。移动端页面使用不带 `; wv` 的浏览器标识。批量读取结果保存在进程内，通过一次性句柄取回，避免大文本超过 Binder 事务限制。
4. **去重与周次差分**。ExpressClient 遍历站点下的 groupList 和包裹列表，合并两次查询中重复的记录。`reconcileCoursesByWeeks` 从原课程扣除目标周，保留其他周次，再加入新课并整理周段。例如只替换第 5 周时，第 4、6 周仍保留原安排。
5. **隐私边界**。凭据与业务备份分离，日志和问题反馈中请勿附带会话或密钥。联网解析会把所需内容发送给服务方。快递截图上传前提示用户自行遮住姓名、电话与账号，取消后可以本机识别。第三方功能依赖已登录会话、页面结构及平台接口，部分请求包含平台签名逻辑。遇到验证码或访问限制，请回到官方应用处理。

## 目录

~~~text
android-inbox/
  AndroidManifest.xml    版本、权限与组件
  build.ps1              编译、签名与 Java 回归
  src/  res/             原生服务及资源
  test/  test-lib/       自动化测试及 JVM 测试桩
outputs/
  事项收件箱-交互原型.html    两端共用的应用入口
  事项收件箱-助手服务.mjs     桌面预览和可选代理
  事项收件箱-离线识别/       前端模块、模型、图标与依赖许可
release/                 本地发布包存放位置，Git 忽略 APK
~~~

## 快速开始

首次安装时夙烟默认离线。如需联网，打开「夙烟 → 联网设置」，选择 DeepSeek 官方接口或湖南师大开物接口，输入自行申请的对应凭据，点击「测试并保存」。凭据加密保存在本机。


### 安装

在仓库的 Releases 页面选择已发布版本，下载 `栖麓v1.0.1.apk`。若尚未发布，可按下方步骤自行构建。Android 8.0 及以上可安装。核对发布说明中的 SHA-256 后，按系统提示授权安装。覆盖安装需要相同包名、兼容版本号和相同签名。自行构建的应用通常使用不同证书，请先备份数据。

### 桌面预览

在仓库根目录使用 Node.js 24 运行以下命令。

~~~powershell
node outputs/事项收件箱-助手服务.mjs
~~~

打开 <http://127.0.0.1:47831/>。可用环境变量 `DEADLINE_INBOX_PORT` 改端口，默认使用 `DEEPSEEK_API_KEY`。使用开物时，在启动前设置 `QILU_AI_PROVIDER=hunnu` 和 `HUNNU_API_KEY`。未提供所选接口的凭据时保持离线。请勿提交密钥。桌面可体验离线导入和数据管理，短信、系统闹铃、官方门户与小组件需要 Android 设备。

### 从源码构建

准备 Windows PowerShell、JDK 17（设置 JAVA_HOME）、Android SDK Platform 35、Build Tools 35.0.0。将 ANDROID_SDK_ROOT 指向 SDK 根目录，确保 TEMP 路径只含 ASCII 字符。

~~~powershell
node --test android-inbox/test/*.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File android-inbox/build.ps1 -ProjectSdk $env:ANDROID_SDK_ROOT
~~~

成功后在 outputs 中得到 `栖麓v1.0.1.apk` 和同内容的 `事项收件箱-Android测试版.apk`。首次构建自动生成本地测试签名，默认保存在 android-inbox/.build，也可用 `-SigningDirectory` 指定外部目录。脚本使用公开的测试口令。自行发行时应单独管理签名和口令，禁止公开签名文件。

### 回归验证

安装 Google Chrome 和 Python 3.12 后运行以下命令。

~~~powershell
python -m pip install playwright
python android-inbox/test/qilu-v101-chrome.py
~~~

审计在 320、390、768、1440 px 下运行，结果写入 outputs/qilu-v101-evidence。旧版本脚本用于留存当时的回归场景。发布连续性检查还需要 SDK Platform Tools、原版 v1.0.0 APK 和同证书签名的两个新版输出。将旧包按原名 `栖麓v1.0.apk` 放入 outputs，将同一新版包复制到 release 并清除该目录的旧包，确保工作树无签名文件（可用外部签名目录），再运行以下命令。自行生成的新签名无法通过这一项。

~~~powershell
$env:QILU_SDK=$env:ANDROID_SDK_ROOT
python android-inbox/test/verify-qilu-v101-apk.py
~~~

### 适配其他高校

先用脱敏样例核对学期起算日、周次和节次表。查看 academic.js、academic-capture.js 和 school-tools.js，添加解析与调课测试。再检查 AcademicPortal、HunnuClient、EamsDownload 和 WebSessionCleaner，分别配置受信任域、登录入口、导出格式和退出范围。保留 HTTPS 与来源检查。尚未适配时优先用手动录入和本地表格导入。

## 免责声明与许可

本项目为独立校园工具，与学校及所列平台无官方隶属关系。课程变更、成绩、余额、物流、预约及支付结果以官方渠道为准。请仅使用本人有权访问的数据并遵守平台规则。识别结果需要人工复核。

原创代码按 [MIT License](LICENSE) 提供，版权归 2026 suyan080515。第三方组件遵循各自许可，详见 [依赖说明](outputs/事项收件箱-离线识别/third-party-notices.txt) 和同目录 LICENSE 文件。品牌、图像和其他素材的使用权请在再发布前单独核对。
