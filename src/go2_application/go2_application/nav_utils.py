"""Shared helpers for the go2_application navigation nodes."""

import math

from geometry_msgs.msg import PoseStamped


def euler_from_quaternion(x, y, z, w):
    """Convert a quaternion into roll, pitch and yaw (unit: rad)."""
    t0 = 2.0 * (w * x + y * z)
    t1 = 1.0 - 2.0 * (x * x + y * y)
    roll = math.atan2(t0, t1)

    t2 = 2.0 * (w * y - z * x)
    t2 = max(-1.0, min(1.0, t2))
    pitch = math.asin(t2)

    t3 = 2.0 * (w * z + x * y)
    t4 = 1.0 - 2.0 * (y * y + z * z)
    yaw = math.atan2(t3, t4)
    return roll, pitch, yaw


def quaternion_from_yaw(yaw):
    """Return the (x, y, z, w) quaternion of a pure yaw rotation."""
    return 0.0, 0.0, math.sin(yaw / 2.0), math.cos(yaw / 2.0)


def make_pose_stamped(node, x, y, yaw=0.0, frame_id='map', z=0.0):
    """Build a PoseStamped in ``frame_id``, stamped with the node clock."""
    pose = PoseStamped()
    pose.header.frame_id = frame_id
    pose.header.stamp = node.get_clock().now().to_msg()
    pose.pose.position.x = float(x)
    pose.pose.position.y = float(y)
    pose.pose.position.z = float(z)
    qx, qy, qz, qw = quaternion_from_yaw(float(yaw))
    pose.pose.orientation.x = qx
    pose.pose.orientation.y = qy
    pose.pose.orientation.z = qz
    pose.pose.orientation.w = qw
    return pose
