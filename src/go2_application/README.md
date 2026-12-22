# go2_application

项目 6《路径规划与自主导航》的导航服务节点，基于 Nav2 的 `nav2_simple_commander`
Python 库实现，运行在 `go2_ros2_sdk`（`go2_driver_node` + slam_toolbox + Nav2）之上。

## 节点与 PDF 例程对应关系

| 可执行文件 | 对应 PDF 例程 | 说明 |
| --- | --- | --- |
| `get_robot_pose` | `get_robot_pose.py` | 1 Hz 查询 TF `map -> base_footprint`，打印平移/四元数/欧拉角，并追加写入 `data.txt` |
| `init_robot_pose` | `init_robot_pose.py` | `BasicNavigator.setInitialPose()`，等价 RViz 的 2D Pose Estimate |
| `nav_to_pose` | `nav_to_pose.py` | `goToPose()` 单点导航，打印预计到达时间，超时自动取消 |
| `waypoint_follower` | `waypoint_follower.py` | `followWaypoints()` 路点导航，路点由参数 `waypoints` 传入 |

## 依赖

运行（不是编译）需要 Nav2 相关包：

```bash
sudo apt install ros-jazzy-navigation2 ros-jazzy-nav2-bringup \
                 ros-jazzy-nav2-simple-commander ros-jazzy-slam-toolbox \
                 ros-jazzy-twist-mux ros-jazzy-foxglove-bridge
```

`nav2_simple_commander` 只是 `exec_depend`，缺失时节点会打印安装提示后退出，不影响 `colcon build`。

## 编译与运行

```bash
cd ~/Utr_go2_ws
source /opt/ros/jazzy/setup.bash
colcon build --packages-select go2_application
source install/setup.bash

# 先启动机器人驱动 + SLAM/Nav2（见 go2_ros2_sdk 的 robot.launch.py）
ros2 run go2_application get_robot_pose --ros-args -p output_file:=/tmp/data.txt
ros2 run go2_application init_robot_pose --ros-args -p initial_x:=0.0 -p initial_y:=0.0 -p initial_yaw:=0.0
ros2 run go2_application nav_to_pose --ros-args -p goal_x:=0.35 -p goal_y:=0.14 -p goal_yaw:=0.0
ros2 run go2_application waypoint_follower --ros-args \
    -p waypoints:="[0.0, 0.0, 0.0, 2.0, 0.0, 0.0, 2.0, 2.0, 1.57]"
```

## 参数

- `get_robot_pose`：`source_frame`(map)、`target_frame`(base_footprint)、`period`(1.0)、`save_file`(true)、`output_file`(data.txt)
- `init_robot_pose`：`initial_x`/`initial_y`/`initial_yaw`(0.0)、`spin_after_set`(true)
- `nav_to_pose`：`goal_x`(0.35)、`goal_y`(0.14)、`goal_yaw`(0.0)、`wait_until_active`(false)、`timeout`(600 s)
- `waypoint_follower`：`waypoints`(x,y,yaw 三元组列表)、`wait_until_active`(true)
