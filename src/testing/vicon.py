from __future__ import annotations

import socket
import struct
import time
from typing import Optional

import numpy as np


def vicon_udp_loop(
    server: socket.socket,
    rigid_pos,
    rigid_vel,
    rigid_rpy,
    pos_start: int = 4,
    rpy_start: int = 7,
    stop_event: Optional[object] = None,
    ready_flag: Optional[object] = None,
) -> None:
    time_table = np.zeros(10)
    pos_table = np.zeros((10, 3))
    counter = 0
    while True:
        if stop_event is not None and stop_event.is_set():
            return
        try:
            packet = server.recvfrom(4096)[0]
        except socket.timeout:
            continue
        counter = 0 if counter == 10 else counter

        pos = [
            struct.unpack("d", packet[8 * (pos_start + i) : 8 * (pos_start + 1 + i)])[0]
            for i in range(3)
        ]
        rpy = [
            struct.unpack("d", packet[8 * (rpy_start + i) : 8 * (rpy_start + 1 + i)])[0]
            for i in range(3)
        ]

        now = time.time_ns() / 1e9
        dt = now - time_table[counter]
        vel = [
            (pos[i] - pos_table[counter, i]) / max(dt, 0.005) for i in range(3)
        ]
        rigid_pos[0], rigid_pos[1], rigid_pos[2] = pos[0], pos[1], pos[2]
        rigid_vel[0], rigid_vel[1], rigid_vel[2] = vel[0], vel[1], vel[2]
        rigid_rpy[0], rigid_rpy[1], rigid_rpy[2] = rpy[0], rpy[1], rpy[2]
        if ready_flag is not None:
            ready_flag.value = 1

        time_table[counter] = now
        pos_table[counter] = np.array(pos[0:3])
        counter += 1


def vicon_udp_process(
    port: int,
    rigid_pos,
    rigid_vel,
    rigid_rpy,
    pos_start: int = 4,
    rpy_start: int = 7,
    stop_event=None,
    ready_flag=None,
) -> None:
    server = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind(("", int(port)))
    server.settimeout(0.2)
    try:
        vicon_udp_loop(
            server,
            rigid_pos,
            rigid_vel,
            rigid_rpy,
            pos_start=pos_start,
            rpy_start=rpy_start,
            stop_event=stop_event,
            ready_flag=ready_flag,
        )
    finally:
        server.close()
