from PIL import Image

EXIF = 0x8769
FOCAL_LENGTH = 0x920A
FOCAL_35MM = 0xA405
PLANE_X = 0xA20E
PLANE_UNIT = 0xA210
UNIT_MM = {2: 25.4, 3: 10.0, 4: 1.0}
FULL_FRAME_DIAGONAL_MM = 43.267


def focal(path):
    image = Image.open(path)
    tags = image.getexif().get_ifd(EXIF)
    width, height = image.size
    focal_mm = tags.get(FOCAL_LENGTH)
    if focal_mm is not None and tags.get(PLANE_X):
        pitch_mm = UNIT_MM.get(tags.get(PLANE_UNIT, 2), 25.4) / float(tags[PLANE_X])
        return float(focal_mm), float(focal_mm) / pitch_mm
    if tags.get(FOCAL_35MM):
        diagonal_px = (width ** 2 + height ** 2) ** 0.5
        f35 = float(tags[FOCAL_35MM])
        return None, f35 / FULL_FRAME_DIAGONAL_MM * diagonal_px
    return None, None