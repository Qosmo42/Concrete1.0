# go2_gesture

项目 8《手势识别》的 ROS2 实现：MediaPipe 检测手部关键点，数伸直的手指数，
保持 `hold_time` 秒后让 Go2 执行对应动作。

| 手指数 | PDF 手势 | 动作 | 发送的 WebRTC 请求 |
| --- | --- | --- | --- |
| 1 | `gesture_one_detected` | `Sit` 坐下 | `api_id=1009` → `rt/api/sport/request` |
| 2 | `gesture_two_detected` | `Hello` 打招呼 | `api_id=1016` |
| 3 | `gesture_three_detected` | `Heart` 比心 | `api_id=1036`（`FingerHeart`） |
| 无手势 | `stand` | `StandUp` 站立 | `api_id=1004` |

手势判定规则与 PDF 完全一致（`landmark 0-5` 距离作 `base`，比较 0-8 / 0-12 /
0-16 / 0-20 与 5-4 的距离）；PDF 里“无手势每帧发 stand”改为**只发一次**，
避免刷屏。

## 依赖

```bash
pip install mediapipe          # 装进 go2_venv
```

另需 `go2_ros2_sdk` 以 `enable_video:=true` 运行，提供 `camera/image_raw`。

## 编译与运行

```bash
cd ~/Utr_go2_ws
source /opt/ros/jazzy/setup.bash
colcon build --packages-select go2_gesture
source install/setup.bash

ros2 run go2_gesture gesture_control --ros-args -p show_image:=true -p hold_time:=5.0
```

## 参数

- `topic`：图像话题，默认 `camera/image_raw`
- `hold_time`：手势保持时间，默认 5.0 s
- `publish_topic`：默认 `webrtc_req`（由 `go2_driver_node` 转发给机器人）
- `robot_topic`：默认 `rt/api/sport/request`
- `area_radius`：检测圆半径，默认 800 px（PDF 同值）
- `show_image`：是否弹出识别画面，默认 `false`
