# dsh-model-badge

Air 本地 DeepSeek Harness 插件。通过原生插槽 `conversation.input.model.label`，
为 `opencode-go` 的 `deepseek-v4.1-flash` 显示官方同款蓝色 `1214` 标签。

- 在 `~/.dsh/profiles/desktop/cordis.patch.yml` 中以 `dsh-model-badge` 启用。
- 其他模型及已有官方标签的模型保持原有显示。
- 如需调整目标模型或标签，编辑 `lib/client.js` 中的 `TARGET`。
- 卸载时删除配置中的对应 insert 条目和本目录即可。
