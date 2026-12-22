"""Save JPEG snapshots of the Go2 front camera.

ROS2 counterpart of the VideoClient.GetImageSample() sample of 项目 7: the
frames are taken from the ``camera/image_raw`` topic published by
``go2_driver_node`` (start it with ``enable_video:=true``).
"""

import datetime
import os

import cv2
import rclpy
from cv_bridge import CvBridge
from rclpy.node import Node
from rclpy.qos import qos_profile_sensor_data
from sensor_msgs.msg import Image


class CameraSnapshot(Node):
    """Periodically write the latest camera frame to a JPEG file."""

    def __init__(self):
        super().__init__('camera_snapshot')

        self.declare_parameter('topic', 'camera/image_raw')
        self.declare_parameter('output_dir', 'images')
        self.declare_parameter('interval', 3.0)
        self.declare_parameter('jpeg_quality', 90)

        topic = self.get_parameter('topic').value
        self.output_dir = os.path.abspath(self.get_parameter('output_dir').value)
        interval = float(self.get_parameter('interval').value)
        self.jpeg_quality = int(self.get_parameter('jpeg_quality').value)

        os.makedirs(self.output_dir, exist_ok=True)
        self.bridge = CvBridge()
        self.latest_frame = None
        self.saved_count = 0

        self.create_subscription(
            Image, topic, self.image_callback, qos_profile_sensor_data)
        self.create_timer(interval, self.save_snapshot)

        self.get_logger().info(
            'Saving frames from %s to %s every %.1f s' %
            (topic, self.output_dir, interval))

    def image_callback(self, msg):
        try:
            self.latest_frame = self.bridge.imgmsg_to_cv2(
                msg, desired_encoding='bgr8')
        except Exception as ex:  # cv_bridge raises CvBridgeError
            self.get_logger().error('cv_bridge conversion failed: %s' % ex)

    def save_snapshot(self):
        if self.latest_frame is None:
            self.get_logger().warn(
                'No frame received yet', throttle_duration_sec=5.0)
            return

        image_name = os.path.join(
            self.output_dir,
            datetime.datetime.now().strftime('%Y%m%d%H%M%S') + '.jpg')
        params = [int(cv2.IMWRITE_JPEG_QUALITY), self.jpeg_quality]

        if cv2.imwrite(image_name, self.latest_frame, params):
            self.saved_count += 1
            self.get_logger().info(
                'Image saved successfully as %s' % image_name)
        else:
            self.get_logger().error('Error: Failed to save image.')


def main(args=None):
    rclpy.init(args=args)
    node = CameraSnapshot()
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
