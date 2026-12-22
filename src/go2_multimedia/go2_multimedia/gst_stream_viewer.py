"""Show the Go2 H264 UDP stream through GStreamer + OpenCV (项目 7).

The pipeline is the one documented in 项目 7: the robot multicasts H264 RTP to
230.1.1.1:1720, OpenCV decodes it with ``CAP_GSTREAMER`` and the frames are
displayed in a window. Press ``q`` or ESC to quit.
"""

import cv2
import rclpy
from rclpy.node import Node

PIPELINE = (
    'udpsrc address={address} port={port} multicast-iface={interface} ! '
    'queue ! application/x-rtp, media=video, encoding-name=H264 ! '
    'rtph264depay ! h264parse ! avdec_h264 ! videoconvert ! '
    'video/x-raw,width={width},height={height},format=BGR ! appsink drop=1'
)


class GstStreamViewer(Node):
    """Open the GStreamer pipeline and display the received frames."""

    def __init__(self):
        super().__init__('gst_stream_viewer')

        self.declare_parameter('interface', 'eth0')
        self.declare_parameter('address', '230.1.1.1')
        self.declare_parameter('port', 1720)
        self.declare_parameter('width', 1280)
        self.declare_parameter('height', 720)

        self.interface = self.get_parameter('interface').value
        self.address = self.get_parameter('address').value
        self.port = int(self.get_parameter('port').value)
        self.width = int(self.get_parameter('width').value)
        self.height = int(self.get_parameter('height').value)

    def build_pipeline(self):
        return PIPELINE.format(
            address=self.address,
            port=self.port,
            interface=self.interface,
            width=self.width,
            height=self.height)

    def run(self):
        pipeline = self.build_pipeline()
        self.get_logger().info('GStreamer pipeline: %s' % pipeline)

        capture = cv2.VideoCapture(pipeline, cv2.CAP_GSTREAMER)
        if not capture.isOpened():
            self.get_logger().error(
                'VideoCapture not opened, please check the network interface '
                'and run: sudo apt install libgstreamer1.0-dev '
                'gstreamer1.0-plugins-bad gstreamer1.0-libav')
            return 1

        try:
            while rclpy.ok():
                rclpy.spin_once(self, timeout_sec=0.0)
                ok, frame = capture.read()
                if not ok:
                    self.get_logger().warn(
                        'Failed to read a frame from the stream',
                        throttle_duration_sec=5.0)
                    continue

                cv2.imshow('Input via Gstreamer', frame)
                key = cv2.waitKey(1) & 0xFF
                if key in (ord('q'), 27):
                    break
        finally:
            capture.release()
            cv2.destroyAllWindows()

        return 0


def main(args=None):
    rclpy.init(args=args)
    node = GstStreamViewer()
    try:
        node.run()
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        if rclpy.ok():
            rclpy.shutdown()


if __name__ == '__main__':
    main()
