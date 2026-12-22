"""Print (and store) the current pose of the Go2 robot.

ROS2 counterpart of the get_robot_pose.py sample of 项目 6: the pose is read
from the TF tree (map -> base_footprint) maintained by slam_toolbox / nav2
instead of being queried from the Unitree SDK directly.
"""

import datetime
import os

import rclpy
from rclpy.duration import Duration
from rclpy.node import Node
from rclpy.time import Time
from tf2_ros import Buffer, TransformException, TransformListener

from go2_application.nav_utils import euler_from_quaternion


class GetRobotPose(Node):
    """Periodically look up the map -> base_footprint transform."""

    def __init__(self):
        super().__init__('get_robot_pose')

        self.declare_parameter('source_frame', 'map')
        self.declare_parameter('target_frame', 'base_footprint')
        self.declare_parameter('period', 1.0)
        self.declare_parameter('save_file', True)
        self.declare_parameter('output_file', 'data.txt')

        self.source_frame = self.get_parameter('source_frame').value
        self.target_frame = self.get_parameter('target_frame').value
        self.period = float(self.get_parameter('period').value)
        self.save_file = bool(self.get_parameter('save_file').value)
        self.output_file = os.path.abspath(self.get_parameter('output_file').value)
        self.output_dir = os.path.dirname(self.output_file) or '.'

        self.tf_buffer = Buffer()
        self.tf_listener = TransformListener(self.tf_buffer, self)
        self.timer = self.create_timer(self.period, self.lookup_pose)

        self.get_logger().info(
            'Looking up %s -> %s every %.2f s' % (self.source_frame, self.target_frame, self.period))
        if self.save_file:
            self.get_logger().info('Pose will be appended to %s' % self.output_file)

    def lookup_pose(self):
        try:
            tf = self.tf_buffer.lookup_transform(
                self.source_frame, self.target_frame, Time(),
                timeout=Duration(seconds=1.0))
        except TransformException as ex:
            self.get_logger().warn(
                'Could not get %s -> %s: %s' % (self.source_frame, self.target_frame, ex),
                throttle_duration_sec=5.0)
            return

        transform = tf.transform
        rotation_euler = euler_from_quaternion(
            transform.rotation.x,
            transform.rotation.y,
            transform.rotation.z,
            transform.rotation.w)

        print('平移:' + str(transform.translation) +
              ' 旋转四元数:' + str(transform.rotation) +
              ' 旋转欧拉角:' + str(rotation_euler))

        if not self.save_file:
            return

        now = datetime.datetime.now()
        line = ('平移:' + str(transform.translation) +
                '旋转四元数:' + str(transform.rotation) +
                ' 旋转欧拉角:' + str(rotation_euler) +
                '/time:' + now.strftime('%H:%M:%S') + '\n')
        try:
            os.makedirs(self.output_dir, exist_ok=True)
            with open(self.output_file, 'a', encoding='utf-8') as file:
                file.write(line)
        except OSError as ex:
            self.get_logger().error('Failed to write %s: %s' % (self.output_file, ex))
            self.save_file = False


def main(args=None):
    rclpy.init(args=args)
    node = GetRobotPose()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        if rclpy.ok():
            rclpy.shutdown()


if __name__ == '__main__':
    main()
