"""Optional pre-release features. Never read target columns here."""
from math import sin, cos, radians, tan, sqrt


def engineer(row):
    theta = radians(float(row['angle_deg']))
    x,y,r,g,t = (float(row[k]) for k in
                 ['x0_m','y0_m','radius_m','gravity','time_s'])
    # Ramp line through the origin: y = -x tan(theta).
    drop = y + x*tan(theta) - r/cos(theta)
    if drop < 0 or g <= 0:
        raise ValueError('Invalid release')
    return dict(slope_accel=g*sin(theta), freefall_m=.5*g*t*t,
                predicted_contact_s=sqrt(2*drop/g))
