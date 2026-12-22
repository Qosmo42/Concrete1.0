"""Send a single navigation goal to Nav2 (项目 6, nav_to_pose.py)."""

import sys

import rclpy
from rclpy.duration import Duration

from go2_application.nav_utils import make_pose_stamped

try:
    from nav2_simple_commander.robot_navigator import BasicNavigator, TaskResult
except ImportError:  # nav2_simple_commander is only an exec_depend
    BasicNavigator = None
    TaskResult = None


def main(args=None):
    rclpy.init(args=args)

    if BasicNavigator is None:
        print('nav2_simple_commander is not installed, please run:\n'
              '  sudo apt install ros-jazzy-nav2-simple-commander',
              file=sys.stderr)
        rclpy.shutdown()
        return 1

    navigator = BasicNavigator()
    navigator.declare_parameter('goal_x', 0.35)
    navigator.declare_parameter('goal_y', 0.14)
    navigator.declare_parameter('goal_yaw', 0.0)
    navigator.declare_parameter('wait_until_active', False)
    navigator.declare_parameter('timeout', 600.0)

    goal_x = float(navigator.get_parameter('goal_x').value)
    goal_y = float(navigator.get_parameter('goal_y').value)
    goal_yaw = float(navigator.get_parameter('goal_yaw').value)
    timeout = float(navigator.get_parameter('timeout').value)

    if navigator.get_parameter('wait_until_active').value:
        navigator.waitUntilNav2Active()

    navigator.get_logger().info(
        'Navigating to: x=%.3f y=%.3f yaw=%.3f' % (goal_x, goal_y, goal_yaw))

    navigator.goToPose(make_pose_stamped(navigator, goal_x, goal_y, goal_yaw))

    while not navigator.isTaskComplete():
        feedback = navigator.getFeedback()
        if feedback is None:
            continue
        remaining = Duration.from_msg(
            feedback.estimated_time_remaining).nanoseconds / 1e9
        navigator.get_logger().info('预计: %.1f s 后到达' % remaining)
        navigation_time = Duration.from_msg(feedback.navigation_time).nanoseconds / 1e9
        if navigation_time > timeout:
            navigator.get_logger().warn('导航超时，取消任务')
            navigator.cancelTask()

    result = navigator.getResult()
    if result == TaskResult.SUCCEEDED:
        navigator.get_logger().info('导航结果：成功')
    elif result == TaskResult.CANCELED:
        navigator.get_logger().warn('导航结果：已取消')
    else:
        navigator.get_logger().error('导航结果：失败')

    navigator.destroy_node()
    if rclpy.ok():
        rclpy.shutdown()
    return 0


if __name__ == '__main__':
    main()
