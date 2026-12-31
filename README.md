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
| [@postbiancheng/dsh-narration-policy](https://www.npmjs.com/package/@postbiancheng/dsh-narration-policy) | 1.7.4 | 叙述策略（npm；我的插件支持更新） |
| [dsh-narration-policy](https://github.com/postbiancheng/dsh-narration-policy) | 1.7.2 | 优化 DeepSeek Harness 的叙述策略 |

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

叙述策略插件索引由本仓库的 GitHub Action 自动同步，无需跨仓库 PAT 或 App 密钥。新版本通过 npm 注册表发布，索引只在 npm 实际可查询后收录；保留旧 Git 版本与其他插件。旧版本迁移时先卸载旧包，再安装 @postbiancheng/dsh-narration-policy，避免重复加载。

- 在 [叙述策略仓库](https://github.com/postbiancheng/dsh-narration-policy) 修改插件并提升 `package.json` 版本，推送到 main 或发布匹配版本的 GitHub Release（例如 `v1.7.3`）。
- 索引仓库约每 10 分钟检测公开 main 和已发布 Release，读取固定提交的 manifest，并等待该提交的源仓库 `test` CI 成功。GitHub 调度可能排队；也可立即手动运行 Actions → **Sync plugin index and deploy Pages**。
- 仅新增尚未收录版本，保留旧版本及其他插件；同版本不会覆盖旧提交，Release tag 必须匹配 package.json。推送冲突会重读并重试，不强推。
- 使用当前索引仓库的短期 GITHUB_TOKEN 提交 index.json 和 README，Pages 由同一工作流显式部署。因为默认 Token 提交不会自动触发现有 Pages 的分支构建，所以 Pages 源设为 GitHub Actions。
- 启用检测脚本不执行外部插件代码，也不会读取或保存任何 PAT。GitHub 对长期无活动的公共仓库可能暂停定时任务；如果发生，在 Actions 页面启用即可。
