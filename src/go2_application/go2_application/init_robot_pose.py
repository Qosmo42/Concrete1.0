"""Initialise the AMCL pose of the robot (项目 6, init_robot_pose.py)."""

import sys

import rclpy

from go2_application.nav_utils import make_pose_stamped

try:
    from nav2_simple_commander.robot_navigator import BasicNavigator
except ImportError:  # nav2_simple_commander is only an exec_depend
    BasicNavigator = None


def main(args=None):
    rclpy.init(args=args)

    if BasicNavigator is None:
        print('nav2_simple_commander is not installed, please run:\n'
              '  sudo apt install ros-jazzy-nav2-simple-commander',
              file=sys.stderr)
        rclpy.shutdown()
        return 1

    navigator = BasicNavigator()
    navigator.declare_parameter('initial_x', 0.0)
    navigator.declare_parameter('initial_y', 0.0)
    navigator.declare_parameter('initial_yaw', 0.0)
    navigator.declare_parameter('spin_after_set', True)

    initial_x = float(navigator.get_parameter('initial_x').value)
    initial_y = float(navigator.get_parameter('initial_y').value)
    initial_yaw = float(navigator.get_parameter('initial_yaw').value)

    initial_pose = make_pose_stamped(navigator, initial_x, initial_y, initial_yaw)
    navigator.get_logger().info(
        'Setting initial pose: x=%.3f y=%.3f yaw=%.3f' %
        (initial_x, initial_y, initial_yaw))

    navigator.setInitialPose(initial_pose)

    if navigator.get_parameter('spin_after_set').value:
        try:
            rclpy.spin(navigator)
        except KeyboardInterrupt:
            pass

    navigator.destroy_node()
    if rclpy.ok():
        rclpy.shutdown()
    return 0


if __name__ == '__main__':
    main()
