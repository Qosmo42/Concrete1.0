"""Follow a list of waypoints with Nav2 (项目 6, waypoint_follower.py)."""

import sys

import rclpy

from go2_application.nav_utils import make_pose_stamped

try:
    from nav2_simple_commander.robot_navigator import BasicNavigator, TaskResult
except ImportError:  # nav2_simple_commander is only an exec_depend
    BasicNavigator = None
    TaskResult = None

DEFAULT_WAYPOINTS = [0.0, 0.0, 0.0, 2.0, 0.0, 0.0, 2.0, 2.0, 1.57]


def main(args=None):
    rclpy.init(args=args)

    if BasicNavigator is None:
        print('nav2_simple_commander is not installed, please run:\n'
              '  sudo apt install ros-jazzy-nav2-simple-commander',
              file=sys.stderr)
        rclpy.shutdown()
        return 1

    navigator = BasicNavigator()
    navigator.declare_parameter('waypoints', DEFAULT_WAYPOINTS)
    navigator.declare_parameter('wait_until_active', True)

    waypoints = list(navigator.get_parameter('waypoints').value)
    if len(waypoints) < 3 or len(waypoints) % 3 != 0:
        navigator.get_logger().error(
            'waypoints must be a multiple of 3 (x, y, yaw triples), got %d values' %
            len(waypoints))
        navigator.destroy_node()
        rclpy.shutdown()
        return 1

    goal_poses = []
    for index in range(0, len(waypoints), 3):
        x, y, yaw = waypoints[index:index + 3]
        goal_poses.append(make_pose_stamped(navigator, x, y, yaw))
        navigator.get_logger().info(
            'Waypoint %d: x=%.2f y=%.2f yaw=%.2f' % (index // 3, x, y, yaw))

    if navigator.get_parameter('wait_until_active').value:
        navigator.waitUntilNav2Active()

    navigator.followWaypoints(goal_poses)

    while not navigator.isTaskComplete():
        feedback = navigator.getFeedback()
        if feedback is None:
            continue
        navigator.get_logger().info(
            '正在前往路点 %s/%d' %
            (getattr(feedback, 'current_waypoint', '?') + 1, len(goal_poses)))

    result = navigator.getResult()
    if result == TaskResult.SUCCEEDED:
        navigator.get_logger().info('路点导航结果：成功')
    elif result == TaskResult.CANCELED:
        navigator.get_logger().warn('路点导航结果：已取消')
    else:
        navigator.get_logger().error('路点导航结果：失败')

    navigator.destroy_node()
    if rclpy.ok():
        rclpy.shutdown()
    return 0


if __name__ == '__main__':
    main()
