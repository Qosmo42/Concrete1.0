from io import BytesIO

import pytest
from PIL import Image
from werkzeug.datastructures import FileStorage

from utils.storage import prepare_image, ImageValidationError


def make_image(fmt, filename):
    stream = BytesIO()
    Image.new("RGB", (100, 100), "white").save(
        stream, format=fmt
    )
    stream.seek(0)
    return FileStorage(stream=stream, filename=filename)


@pytest.mark.parametrize("fmt, filename", [
    ("PNG", "photo.jpg"),
    ("JPEG", "photo.png"),
    ("WEBP", "photo.jpg"),
    ("PNG", "photo.webp"),
    ("JPEG", "photo.jpeg"),
])
def test_supported_image_formats(fmt, filename):
    result = prepare_image(make_image(fmt, filename))

    with Image.open(BytesIO(result)) as image:
        assert image.format == "JPEG"
        image.load()


def test_unsupported_image_disguised_as_jpg():
    with pytest.raises(ImageValidationError):
        prepare_image(make_image("GIF", "photo.jpg"))


def test_corrupt_image():
    file = FileStorage(
        stream=BytesIO(b"not an image"),
        filename="photo.jpg",
    )

    with pytest.raises(ImageValidationError):
        prepare_image(file)


def test_unsupported_extension():
    with pytest.raises(ImageValidationError):
        prepare_image(make_image("PNG", "photo.exe"))
