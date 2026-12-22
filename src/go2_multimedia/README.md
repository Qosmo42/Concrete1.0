# go2_multimedia

项目 7《多媒体数据获取》的 ROS2 实现，对应 PDF 中的 JPEG 拍照服务与 H264 图传。

| 可执行文件 | 对应 PDF 内容 | 说明 |
| --- | --- | --- |
| `camera_snapshot` | `VideoClient::GetImageSample()` 拍照例程 | 订阅 `camera/image_raw`（由 `go2_driver_node` 的 `enable_video:=true` 发布，BEST_EFFORT），按 `interval` 秒存一张 JPEG |
| `gst_stream_viewer` | GStreamer + `cv::VideoCapture(CAP_GSTREAMER)` 拉流例程 | 用 PDF 里的 `udpsrc … appsink` pipeline（默认 `230.1.1.1:1720`）解码并显示，按 `q`/ESC 退出 |

## 依赖

```bash
sudo apt install libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev \
                 libgstreamer-plugins-bad1.0-dev gstreamer1.0-plugins-base \
                 gstreamer1.0-plugins-good gstreamer1.0-plugins-bad \
                 gstreamer1.0-plugins-ugly gstreamer1.0-libav gstreamer1.0-tools
```

`camera_snapshot` 只用 `cv_bridge` + `opencv`（本工作区 `go2_venv` 里已有 opencv-python）。

## 编译与运行

```bash
cd ~/Utr_go2_ws
source /opt/ros/jazzy/setup.bash
colcon build --packages-select go2_multimedia
source install/setup.bash

# 驱动要开视频：ros2 run go2_robot_sdk go2_driver_node ... -p enable_video:=true
ros2 run go2_multimedia camera_snapshot --ros-args -p output_dir:=/tmp/go2_images -p interval:=3.0
ros2 run go2_multimedia gst_stream_viewer --ros-args -p interface:=eno1
```

无 ROS 节点时也可以直接命令行看图传流（PDF 原命令）：

```bash
gst-launch-1.0 udpsrc address=230.1.1.1 port=1720 multicast-iface=eno1 ! queue ! \
    application/x-rtp, media=video, encoding-name=H264 ! rtph264depay ! h264parse ! \
    avdec_h264 ! videoconvert ! autovideosink
```

## 参数

- `camera_snapshot`：`topic`(camera/image_raw)、`output_dir`(images)、`interval`(3.0 s)、`jpeg_quality`(90)
- `gst_stream_viewer`：`interface`(eth0)、`address`(230.1.1.1)、`port`(1720)、`width`(1280)、`height`(720)
