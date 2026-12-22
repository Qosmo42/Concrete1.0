# Go2 项目部署说明（ROS2 Humble）

环境：Ubuntu 22.04 + ROS2 Humble，Unitree Go2 真机，WebRTC 连接。

目录里应该有：

```
src/    6 个功能包
maps/   go2_map.yaml / go2_map.pgm / go2_map.posegraph / go2_map.data
```

## 1. 安装依赖

```bash
sudo apt update
sudo apt install -y \
  ros-humble-desktop ros-humble-navigation2 ros-humble-nav2-bringup \
  ros-humble-nav2-simple-commander ros-humble-slam-toolbox \
  ros-humble-tf2-sensor-msgs ros-humble-tf-transformations \
  ros-humble-foxglove-bridge ros-humble-joy ros-humble-teleop-twist-joy \
  ros-humble-twist-mux ros-humble-cv-bridge ros-humble-image-transport \
  ros-humble-compressed-image-transport ros-humble-vision-msgs \
  ros-humble-image-tools ros-humble-rmw-cyclonedds-cpp \
  python3-colcon-common-extensions python3-rosdep2 python3-pip \
  clang portaudio19-dev

python3 -m pip install -r src/go2_ros2_sdk/requirements.txt
python3 -m pip install --no-deps mediapipe==0.10.21
python3 -m pip install "numpy==1.26.4" "opencv-python==4.11.0.86" "opencv-contrib-python==4.11.0.86"
```

## 2. 编译

```bash
cd <工作区>
source /opt/ros/humble/setup.bash
colcon build
```

## 3. 环境变量

每个终端执行：

```bash
source /opt/ros/humble/setup.bash
source install/local_setup.bash
export ROBOT_IP=192.168.123.161
export CONN_TYPE=webrtc
export ROS_DOMAIN_ID=0
```

## 4. 连接检查

```bash
ping -c2 192.168.123.161
curl -s -o /dev/null -w '%{http_code}\n' http://192.168.123.161:9991/con_notify
```

返回 200 说明机器人正常。手机 App 要先断开，WebRTC 主控只有一个。

## 5. 建图

```bash
ros2 launch go2_robot_sdk robot.launch.py
```

不需要的节点可以关掉：`rviz2:=false foxglove:=false joystick:=false`。

保存地图：

```bash
ros2 service call /slam_toolbox/save_map slam_toolbox/srv/SaveMap \
  "{name: {data: '<工作区>/maps/go2_map'}}"

ros2 service call /slam_toolbox/serialize_map slam_toolbox/srv/SerializePoseGraph \
  "{filename: '<工作区>/maps/go2_map'}"
```

返回 `result=0` 表示成功。

## 6. 导航

```bash
ros2 launch go2_robot_sdk navigation.launch.py map:=<工作区>/maps/go2_map.yaml
```

先初始化位姿（RViz 里用 2D Pose Estimate，或命令行）：

```bash
ros2 run go2_application init_robot_pose --ros-args -p initial_x:=0.0 -p initial_y:=0.0 -p initial_yaw:=0.0
```

发送目标点：

```bash
ros2 action send_goal /navigate_to_pose nav2_msgs/action/NavigateToPose \
"{pose:{header:{frame_id: map},pose:{position:{x: -8.4,y: 13.2,z: 0.0},orientation:{x: 0.0,y: 0.0,z: 0.0,w: 1.0}}}}" --feedback
```

也可以：

```bash
ros2 run go2_application nav_to_pose --ros-args -p goal_x:=-8.4 -p goal_y:=13.2 -p goal_yaw:=1.57
```

地图坐标范围 x∈[-14.42,-6.35]，y∈[5.25,16.36]，目标点要在图内。

## 7. 检查

```bash
ros2 param get /map_server yaml_filename
ros2 lifecycle get /bt_navigator
ros2 topic echo /scan --once --qos-reliability best_effort --field ranges
ros2 run go2_application get_robot_pose
```

## 8. 说明

这套代码原来在 Jazzy 上跑，迁到 Humble 时有些地方要留意：

- `requirements.txt` 里锁了 numpy 1.26.4，别升到 2.x，ROS 的 `cv_bridge` 是按 numpy 1.x 编译的。
- mediapipe 用 0.10.x，新版本去掉了 `mp.solutions`。
- Nav2 的参数文件里有些插件名和参数名两个发行版写法不同（behavior 插件、progress checker、bt_navigator 的 BT 节点注册、twist_mux 的 stamped 设置）。如果 `behavior_server` 或 `bt_navigator` 起不来，可以对照 `/opt/ros/humble/share/nav2_bringup/params/nav2_params.yaml` 看看。
- `nav2_params.yaml` 里 `map_server` 段不要写 `yaml_filename`，导航时从 launch 传。
- 导航的 `teleop` 不要设成 false，`cmd_vel_out` 只有 twist_mux 在发。
- 指导书里手动加 amcl 那一步可以跳过，`navigation.launch.py` 里已经带了。

## 9. 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| 图像节点报 `getCvType` 相关错误 | numpy 版本不对 | 降到 1.26.4 |
| `module 'mediapipe' has no attribute 'solutions'` | mediapipe 版本不对 | 装 0.10.21 |
| `Failed to load behavior plugin` | 插件名写法不对 | 对照 Humble 默认参数检查 |
| bt_navigator 启动失败 | BT 节点注册配置不同 | 对照 Humble 默认参数检查 |
| RViz 没地图，日志 `yaml-filename parameter is empty` | 参数里写了 `yaml_filename` | 从 yaml 里删掉 |
| `Connection refused` | ROBOT_IP 填错 | 机器人为 192.168.123.161 |
| `502` | 连不上机器人 | 关手机 App，检查网络 |
| `/scan` 没数据 | QoS 不一致 | 用 best_effort 订阅 |
| `tts_node` 报 API key | 没有语音 key | 不影响导航 |

另外，摄像头 `/camera/image_raw` 目前解不出来（H.264 解码错误），导航用不到；这台 Go2 没有开 SSH。
