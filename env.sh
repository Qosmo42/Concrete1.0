#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Go2 ROS2 工作区环境变量（Ubuntu 24.04 + ROS2 Jazzy + go2_venv）
#
# 用法：  cd ~/Utr_go2_ws && source env.sh
#
# 为什么需要这个文件：
#   1) Ubuntu 24.04 只有 ROS2 Jazzy，没有 Humble，所以所有 humble 路径都要换；
#   2) 指导书里的 pip 包（aiortc / opencv / mediapipe / torch ...）装在 go2_venv 里，
#      而 /opt/ros/jazzy/bin/ros2 的 shebang 固定是 /usr/bin/python3，
#      `source go2_venv/bin/activate` 对 ros2 launch 启动的节点无效，
#      只能通过 PYTHONPATH 把 venv 的 site-packages 注入给系统解释器。
# ---------------------------------------------------------------------------

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
    echo "该脚本需要用 source 执行：  source env.sh" >&2
    exit 1
fi

_GO2_WS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
_GO2_SITE="$_GO2_WS/go2_venv/lib/python3.12/site-packages"

# 1. ROS2 Jazzy
export ROS_DISTRO=jazzy
# shellcheck disable=SC1091
. /opt/ros/jazzy/setup.bash

# 2. 本工作区编译产物（还没编译过就跳过）
if [ -f "$_GO2_WS/install/local_setup.bash" ]; then
    # shellcheck disable=SC1091
    . "$_GO2_WS/install/local_setup.bash"
fi

# 3. 把 venv 的第三方库注入系统 python（幂等，可重复 source）
case ":$PYTHONPATH:" in
    *":$_GO2_SITE:"*) ;;
    *) export PYTHONPATH="$_GO2_SITE${PYTHONPATH:+:$PYTHONPATH}" ;;
esac

# 4. 机器人连接参数（换成自己机器狗的 IP；手机 App 里 设备/数据/整机自动检测 查看）
export ROBOT_IP="${ROBOT_IP:-192.168.123.161}"
export CONN_TYPE="${CONN_TYPE:-webrtc}"

# 5. DDS / ROS 通信
export ROS_DOMAIN_ID="${ROS_DOMAIN_ID:-0}"
# WebRTC 模式下 FastDDS 够用；如果要走 DDS(cyclonedds) 直连机器狗，
# 先 sudo apt install ros-jazzy-rmw-cyclonedds-cpp 再 export RMW_IMPLEMENTATION=rmw_cyclonedds_cpp
export RMW_IMPLEMENTATION="${RMW_IMPLEMENTATION:-rmw_fastrtps_cpp}"

# 6. 自检：确认 venv 里的 numpy/cv2/mediapipe 与 ROS 侧的 cv_bridge 没有 ABI 冲突
go2_check() {
    /usr/bin/python3 - <<'PY'
import cv2, numpy
import cv_bridge
from cv_bridge import CvBridge
try:
    from cv_bridge.boost.cv_bridge_boost import getCvType  # noqa: F401
    boost = "ok"
except ImportError:
    boost = "缺失(numpy2 与 ROS cv_bridge 冲突)"
print("numpy     :", numpy.__version__)
print("cv2       :", cv2.__version__)
print("cv_bridge :", cv_bridge.__file__)
print("cvtColor  :", boost)
try:
    import mediapipe
    print("mediapipe :", mediapipe.__version__,
          "| solutions API:", hasattr(mediapipe, "solutions"))
except ImportError as ex:
    print("mediapipe : 未安装", ex)
PY
}

# 7. 联机自检：先确认 ROBOT_IP 到底是谁，再确认 WebRTC 起没起
#    用法：go2_net            用当前的 ROBOT_IP
#          go2_net 192.168.123.161
go2_net() {
    local ip="${1:-$ROBOT_IP}"
    local self

    # 最常见的坑：把本机网卡地址当成机器人 IP，结果 driver 连的是自己
    self="$(ip -4 -o addr show 2>/dev/null | awk -v i="$ip" '$4 ~ "^"i"/" {print $2; exit}')"
    if [ -n "$self" ]; then
        echo "[✗] $ip 是本机 $self 的地址，不是机器狗" >&2
        echo "    网线直连时：本机 192.168.123.99，机器狗 192.168.123.161" >&2
        return 1
    fi

    ping -c 2 -W 1 "$ip" >/dev/null 2>&1 || { echo "[✗] ping $ip 不通（没插网线 / 狗没开机 / 不同网段）" >&2; return 1; }

    local code
    code="$(curl -s -o /dev/null -m 4 -w '%{http_code}' "http://$ip:9991/con_notify" 2>/dev/null)"
    echo "[✓] $ip ping 通，WebRTC :9991 -> ${code:-超时}"
    if [ "$code" != "200" ]; then
        echo "[!] WebRTC 没就绪：多半是手机 App 还连着（主控权只有一个），或机器人刚开机" >&2
        return 1
    fi
}

echo "[env] ROS_DISTRO=$ROS_DISTRO  ROBOT_IP=$ROBOT_IP  CONN_TYPE=$CONN_TYPE"
echo "[env] venv site-packages 已注入 PYTHONPATH；自检用 go2_check，联机检查用 go2_net"
unset _GO2_SITE
