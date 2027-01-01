# dsh-plugins

DeepSeek Harness（DSH）插件索引源及插件源码。

## 添加索引源 / Add index source

在 DSH 中打开 **插件**，启用实验性插件 **自定义插件索引**，然后进入 **发现（Discover）** → **添加索引源**，填入以下任一地址：

- 推荐（GitHub Pages，发现页下拉菜单显示简短名称）：https://postbiancheng.github.io/dsh-plugins/index.json
- Git 仓库：https://github.com/postbiancheng/dsh-plugins
- 原始 JSON：https://raw.githubusercontent.com/postbiancheng/dsh-plugins/main/index.json

添加后选择插件并确认安装即可。

## 插件列表 / Plugins

| 插件 | 版本 | 说明 |
| --- | --- | --- |
| [dsh-model-badge](plugins/dsh-model-badge/) | 1.0.0 | 为 OpenCode Go 的 DeepSeek V4.1 Flash 显示蓝色 1214 标签 |
| [@postbiancheng/dsh-narration-policy](https://www.npmjs.com/package/@postbiancheng/dsh-narration-policy) | 1.8.0 | 叙述策略（npm；我的插件支持更新） |

如果之前手动在 cordis.patch.yml 中通过本地文件路径启用了同一个插件，请在从索引安装前移除原来的手动配置，避免重复加载。

## 发布插件或新版本 / Publishing

1. 将插件放入 plugins/插件名/。插件的 package.json 需要声明 dsh.bundle.patch，例如 "./cordis.patch.yml"，并提交可直接运行的代码。更新已有插件时，先提升 package.json 中的版本号。
2. 先提交插件改动，记录该提交的 40 位 SHA 和 Unix 秒级时间戳：

       git rev-parse HEAD
       git show -s --format=%ct HEAD

3. 在根目录 index.json 中新增插件，或在已有插件的 versions 中新增版本。版本号需与插件的 package.json 一致，publishTimestamp 填写上面的时间戳，source 填写：

       {
         "type": "git",
         "url": "https://github.com/postbiancheng/dsh-plugins",
         "commit": "<40位提交SHA>",
         "path": "plugins/<插件名>"
       }

4. 校验 index.json 后，单独提交索引改动，并推送到 main。

## 自动更新 / Automatic publishing

叙述策略只从 npm 注册表同步，不再收录旧 Git 安装入口。旧包用户可卸载旧包并安装 `@postbiancheng/dsh-narration-policy`，原配置保留不变。

- 在插件仓库提升 `package.json` 版本，推送 main 或发布匹配版本 Release；源仓库 Action 测试后通过 OIDC 自动发包。
- 本仓库约每十分钟从官方 npm 注册表读取已发布版本，保留历史 npm 版本和其他插件，不会覆盖相同版本。
- 同步只读取公开元数据，不执行插件代码，也不需要跨仓库 PAT 或 App 密钥。可手动运行 **Sync plugin index and deploy Pages** 加快同步。
