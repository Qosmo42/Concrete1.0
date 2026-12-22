"""Control the Go2 with hand gestures recognised by MediaPipe (项目 8).

ROS2 counterpart of the gesture sample of 项目 8:

* frames come from ``camera/image_raw`` (start ``go2_driver_node`` with
  ``enable_video:=true``);
* actions are not sent through ``SportClient`` (DDS/RPC) but through
  ``/webrtc_req``, which ``go2_driver_node`` forwards to
  ``rt/api/sport/request``: Sit=1009, Hello=1016, FingerHeart=1036, StandUp=1004;
* a gesture has to be held ``hold_time`` seconds (PDF: 5 s) before it is sent,
  and it is sent only once until the hand disappears.
"""

import time

import cv2
import numpy as np
import rclpy
from cv_bridge import CvBridge
from go2_interfaces.msg import WebRtcReq
from rclpy.node import Node
from rclpy.qos import qos_profile_sensor_data
from sensor_msgs.msg import Image

try:
    import mediapipe as mp
except ImportError:  # pip dependency, not needed to build the package
    mp = None

# flag (number of extended fingers) -> (state name, api_id, action name)
GESTURE_COMMANDS = {
    1: ('gesture_one_detected', 1009, 'Sit'),
    2: ('gesture_two_detected', 1016, 'Hello'),
    3: ('gesture_three_detected', 1036, 'FingerHeart'),
}
STAND_COMMAND = ('stand', 1004, 'StandUp')


class GestureControl(Node):
    """Detect 1/2/3 extended fingers and trigger the matching Go2 action."""

    def __init__(self):
        super().__init__('gesture_control')

        self.declare_parameter('topic', 'camera/image_raw')
        self.declare_parameter('hold_time', 5.0)
        self.declare_parameter('publish_topic', 'webrtc_req')
        self.declare_parameter('robot_topic', 'rt/api/sport/request')
        self.declare_parameter('area_radius', 800)
        self.declare_parameter('show_image', False)

        topic = self.get_parameter('topic').value
        self.hold_time = float(self.get_parameter('hold_time').value)
        publish_topic = self.get_parameter('publish_topic').value
        self.robot_topic = self.get_parameter('robot_topic').value
        self.area_radius = int(self.get_parameter('area_radius').value)
        self.show_image = bool(self.get_parameter('show_image').value)

        self.bridge = CvBridge()
        self.publisher = self.create_publisher(WebRtcReq, publish_topic, 10)
        self.create_subscription(
            Image, topic, self.image_callback, qos_profile_sensor_data)

        self.mp_hands = mp.solutions.hands
        self.drawing_utils = mp.solutions.drawing_utils
        self.hands = self.mp_hands.Hands(
            min_detection_confidence=0.5, min_tracking_confidence=0.5)

        self.pending_gesture = None
        self.pending_since = 0.0
        self.last_sent = None

        self.get_logger().info(
            'Listening on %s, gestures are sent to %s' % (topic, publish_topic))

    def image_callback(self, msg):
        try:
            image = self.bridge.imgmsg_to_cv2(msg, desired_encoding='bgr8')
        except Exception as ex:  # cv_bridge raises CvBridgeError
            self.get_logger().error('cv_bridge conversion failed: %s' % ex)
            return

        mask = self.draw_detection_area(image)
        img_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        masked_image = cv2.bitwise_and(img_rgb, img_rgb, mask=mask)
        result = self.hands.process(masked_image)

        flag = 0
        if result.multi_hand_landmarks:
            for hand_lms in result.multi_hand_landmarks:
                self.drawing_utils.draw_landmarks(
                    image, hand_lms, self.mp_hands.HAND_CONNECTIONS)
                flag = self.count_extended_fingers(hand_lms.landmark)
                if flag >= 10:
                    flag = 10

        self.update_gesture(flag)

        cv2.putText(image, str(flag), (50, 50), 0, 1.3, (0, 0, 255), 3)
        if self.show_image:
            cv2.imshow('front_camera', image)
            if cv2.waitKey(1) & 0xFF == 27:
                cv2.destroyWindow('front_camera')
                self.show_image = False

    def draw_detection_area(self, image):
        """Build the circular mask used by the PDF sample."""
        height, width, _ = image.shape
        center = (width // 2, (height // 2) - 200)
        mask = np.zeros((height, width), dtype=np.uint8)
        cv2.circle(mask, center, self.area_radius, 255, thickness=-1)
        cv2.circle(image, center, self.area_radius, (0, 255, 0), 2)
        return mask

    @staticmethod
    def count_extended_fingers(landmarks):
        """Count extended fingers with the distance rule of the PDF sample."""
        def dist(a, b):
            return pow(a.x - b.x, 2) + pow(a.y - b.y, 2)

        wrist = landmarks[0]
        index_mcp = landmarks[5]
        base = dist(wrist, index_mcp) / 0.6

        fingers = 0
        for tip in (8, 12, 16, 20):
            if dist(wrist, landmarks[tip]) > base:
                fingers += 1
        if dist(index_mcp, landmarks[4]) > base * 0.3:
            fingers += 1
        return fingers

    def update_gesture(self, flag):
        """Apply the 5 s hold rule and publish the matching command."""
        now = time.time()
        gesture = GESTURE_COMMANDS.get(flag)

        if gesture is None:
            self.pending_gesture = None
            if self.last_sent is not None:
                self.send_command(STAND_COMMAND)
                self.last_sent = None
            return

        if self.pending_gesture != flag:
            self.pending_gesture = flag
            self.pending_since = now
            return

        if now - self.pending_since < self.hold_time:
            return

        if self.last_sent == gesture[0]:
            return

        self.send_command(gesture)
        self.last_sent = gesture[0]

    def send_command(self, command):
        name, api_id, action = command
        request = WebRtcReq()
        request.topic = self.robot_topic
        request.api_id = api_id
        request.parameter = ''
        request.priority = 0
        self.publisher.publish(request)
        self.get_logger().info(
            'Gesture %s -> %s (api_id=%d)' % (name, action, api_id))


def main(args=None):
    rclpy.init(args=args)

    if mp is None:
        print('mediapipe is not installed, please run: pip install mediapipe')
        rclpy.shutdown()
        return 1

    node = GestureControl()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        if rclpy.ok():
            rclpy.shutdown()
    return 0


if __name__ == '__main__':
    main()
