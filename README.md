# 回合结束提示音 · dsh-astra-sound-notify

当 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的代理完成一轮工作时，在运行 Host 的电脑上播放一声短提示音。

> 社区插件，不是 DeepSeek 官方产品。
>
> 从 v1.1.0 起本项目改名为 `dsh-astra-sound-notify`；旧名 `dsh-sound-notify` 不再使用，避免与同名社区插件混淆。

## 功能

- 监听 Host 的 `agent/status`，在同一个代理从 `running` 转到 `idle` 时响一次。
- 响铃在 Host 端执行，所以等待后台任务结束的长回合、后台会话或定时任务也有效。
- 默认有 1200 ms 冷却时间，多个代理同时结束只响一次。
- 可以独立关闭子代理提示音（默认开启），不影响主代理或其他通知。
- 提供 `system`、`beep` 以及自定义音频文件路径三种声音模式；播放进程不阻塞代理主循环。

## 安装

```text
plugin_manager install_bundle github:camik86/dsh-astra-sound-notify
```

或：

```bash
dsh plugin --profile desktop add github:camik86/dsh-astra-sound-notify
```

在 DSH 的插件管理里打开「回合结束提示音」的配置页，可开关「子代理完成时播放提示音」；停用该插件即可关闭全部提示音。

## 配置

```yaml
- id: sound-notify
  name: dsh-astra-sound-notify
  config:
    enabled: true
    sound: system      # system | beep | 绝对路径 .wav/.aiff
    cooldownMs: 1200
    notifySubagents: true
```

`sound: system` 使用随包自带的原创合成提示音；在 Windows 上缺失资源时回退到系统音或短蜂鸣，macOS 回退到系统提示音，Linux 使用 `paplay`/`aplay` 或终端铃。提示音只在运行 Host 的机器上可听，浏览器在另一台设备上不会听到。

## 诊断与测试

诊断日志位于系统临时目录的 `dsh-astra-sound-notify.log`（上限 64 KiB）。运行测试：

```bash
node --test
```

## 许可

[MIT](LICENSE)；随包 `assets/done.wav` 为本项目合成的提示音。
