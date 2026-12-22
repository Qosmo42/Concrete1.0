from setuptools import find_packages, setup

package_name = 'go2_multimedia'

setup(
    name=package_name,
    version='0.0.0',
    packages=find_packages(exclude=['test']),
    data_files=[
        ('share/ament_index/resource_index/packages',
         ['resource/' + package_name]),
        ('share/' + package_name, ['package.xml']),
    ],
    install_requires=['setuptools'],
    zip_safe=True,
    maintainer='leo',
    maintainer_email='leo@example.com',
    description='Multimedia nodes (camera snapshot and GStreamer stream) for the Unitree Go2',
    license='Apache-2.0',
    tests_require=['pytest'],
    entry_points={
        'console_scripts': [
            'camera_snapshot = go2_multimedia.camera_snapshot:main',
            'gst_stream_viewer = go2_multimedia.gst_stream_viewer:main',
        ],
    },
)
