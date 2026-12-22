# Phicomm DC1 MQTT

Home Assistant 自定义集成，适用于运行 [qlwz/esp_dc1](https://github.com/qlwz/esp_dc1) 固件的斐讯 DC1 插排。使用 Home Assistant 原生 MQTT，每台插排使用一个配置条目。已在 Home Assistant Core 2026.12.2 和 CPython 3.14.10 上通过离线测试。

## 安装与配置

1. 配置 Home Assistant 的 [MQTT 集成](https://www.home-assistant.io/integrations/mqtt/)。
2. 将本仓库的 `custom_components/phicomm_dc1_mqtt` 目录复制到 Home Assistant 配置目录下的 `custom_components`，然后重启 Home Assistant。
3. 在“设置 → 设备与服务”中确认发现，或手动添加 **Phicomm DC1 MQTT**。默认前缀 `dc1` 支持通过 availability、HEARTBEAT 或 energy 主题发现。使用其他前缀时手动填写 UID 和前缀，大小写与设备实际发布的主题一致。

UID 转为小写后用于配置去重及默认实体 ID。显示名称可自定义。重新配置可调整显示名称、前缀和 MAC，UID 固定。调整主题前缀前，请确认新主题仍对应同一台插排。选项保存后由 Home Assistant 重载条目。

| 选项 | 默认值 | 用途 |
| --- | ---: | --- |
| `poll_interval` | 300 | 报告间隔，单位秒。填 0 关闭定时报告。 |
| `max_voltage_guard` | 300 | 电压上限，单位 V。 |
| `max_power_guard` | 4000 | 有功功率上限，单位 W。 |
| `max_energy_jump_kwh` | 50 | 累计电量的单次最大正增量，单位 kWh。 |

## 状态与电量

开关 1 控制总开关与 USB，开关 2 至 4 控制三个插孔。集成只发小写 `on` / `off`（QoS 0、retain=false），由 `stat/powerN` 反馈更新开关状态。收到离线 LWT 时，该设备的实体均显示为不可用。

MQTT Broker 确认全部订阅后，集成发送一次空载荷 `cmnd/report`，随后在实时上线、HA Birth 或定时到期时请求报告。订阅收到的历史上线和 Birth 消息不会触发额外请求。集成没有电量重置功能。

累计与今日电量恢复上一份兼容的 kWh 状态。首装或缺少恢复值时，首份有效实时累计电量建立基线。若 retained 帧的累计电量低于基线，集成丢弃整帧并请求一次新报告，初次订阅报告也可以覆盖该请求。今日和昨日电量随实时包更新，今日电量允许在日切时归零。累计电量回退不超过 0.001 kWh 时保持原基线。更大的回退或超过阈值的正增量会被拒收。设备长期离线时，调整正增量阈值前先核对设备读数。

## Device Registry 与 UniFi

可预填 MAC，或由有效 HEARTBEAT 首次登记。HEARTBEAT 也用于更新固件版本和本地管理地址。HA 2026.12.2 每个设备卡归属于一个 ConfigEntry。设备通过相同 MAC 在 HA 的关联设备 API 中互相识别，各自使用独立设备卡。参见 [Home Assistant 设备注册表](https://contributors.home-assistant.io/core/integrations/device-registry/)与[关联设备 API](https://contributors.home-assistant.io/blog/2026/08/19/device-registry-websocket-api-changes/)。

## 从 MQTT YAML 迁移

1. 如果有多台设备，可先添加一台没有 YAML 遗留项的设备。确认实体 ID、上下线、报告和开关反馈后，再逐台迁移。
2. 备份 Home Assistant 配置、ConfigEntry、实体和设备注册表、Restore State 以及 Recorder 数据库。记录旧实体 ID、自定义设置和统计 ID，核对当前实时累计电量。
3. 从 YAML 中移除该设备的旧实体定义并重载 MQTT，保留原实体注册项。确认旧实体已卸载，再添加 DC1。对仍关联 MQTT 主配置条目的旧项，勾选配置界面中的卸载确认。
4. 集成用 HA 的实体注册表 API 原地转移合适的旧项，保留原实体 ID、注册表主键及自定义设置。遇到实体仍运行、注册项归属冲突或 YAML 残留时，整台迁移会停止。检查 HA 日志并解决冲突，再重载集成。
5. 核对统计 ID、历史数据和新样本。若需回退，先停用新条目，再使用备份恢复相同时间点的配置和历史数据。仅重新启用 YAML 可能导致实体 ID 重复。

## 离线测试

测试使用 HA 2026.12.2 wheel 和同一 [Core 标签下的 pytest-homeassistant](https://github.com/home-assistant/core/tree/2026.12.2/packages/pytest-homeassistant) 官方 fixture。测试数据为合成数据，MQTT 使用模拟传输，保留 Home Assistant 的原生配置流、实体注册表、状态恢复和 SQLite Recorder。

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install 'homeassistant==2026.12.2' 'aiohasupervisor==0.11.0' /path/to/core-2026.12.2/packages/pytest-homeassistant
python3 -m pytest -q
python3 -m compileall -q custom_components tests
git diff --check
```

本仓库目前未声明集成源码的许可。斐讯 DC1 固件和 Home Assistant 各自的许可见上游项目。
