from io import BytesIO
from pathlib import Path
from uuid import uuid4
import warnings

from flask import current_app
from PIL import Image, ImageOps, UnidentifiedImageError
from supabase import create_client

from constants import MAX_IMAGE_BYTES


class ImageValidationError(ValueError):
    pass


class StorageError(RuntimeError):
    pass


def storage_bucket():
    factory = current_app.config.get("ITEM_STORAGE_FACTORY")
    if factory:
        return factory()

    client = create_client(
        current_app.config["SUPABASE_URL"],
        current_app.config["SUPABASE_SECRET_KEY"],
    )

    return client.storage.from_(
        current_app.config.get("SUPABASE_BUCKET", "item-images")
    )


def prepare_image(file):
    if not file or not file.filename:
        raise ImageValidationError("Select an image.")

    extension = Path(file.filename).suffix.lower()

    allowed = {
        ".jpg": "JPEG",
        ".jpeg": "JPEG",
        ".png": "PNG",
        ".webp": "WEBP",
    }

    if extension not in allowed:
        raise ImageValidationError(
            "Use a JPG, PNG or WebP image."
        )

    raw = file.stream.read(MAX_IMAGE_BYTES + 1)

    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise ImageValidationError(
            "Image must be smaller than 5 MB."
        )

    try:
        with warnings.catch_warnings():
            warnings.simplefilter(
                "error", Image.DecompressionBombWarning
            )

            with Image.open(BytesIO(raw)) as image:
                if image.format not in allowed.values():
                    raise ImageValidationError(
                        "Use a valid JPG, PNG or WebP image."
                    )

                if (
                    image.width * image.height > 25_000_000
                    or max(image.size) > 10000
                ):
                    raise ImageValidationError(
                        "Image dimensions are too large."
                    )

                if getattr(image, "is_animated", False):
                    raise ImageValidationError(
                        "Animated images are not supported."
                    )

                image.verify()

            with Image.open(BytesIO(raw)) as image:
                image.load()
                image = ImageOps.exif_transpose(image)
                image.thumbnail((1400, 1400))

                rgba = image.convert("RGBA")
                clean = Image.new("RGB", rgba.size, "white")
                clean.paste(rgba, mask=rgba.getchannel("A"))

                output = BytesIO()
                clean.save(
                    output,
                    format="JPEG",
                    quality=85,
                    optimize=True,
                )

                return output.getvalue()

    except ImageValidationError:
        raise
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ):
        raise ImageValidationError(
            "Invalid or corrupted image."
        ) from None


def save_item_image(file, owner_id):
    content = prepare_image(file)
    key = f"{int(owner_id)}/{uuid4().hex}.jpg"

    try:
        storage_bucket().upload(
            path=key,
            file=content,
            file_options={
                "content-type": "image/jpeg",
                "upsert": "false",
            },
        )
    except Exception:
        raise StorageError(
            "Image upload failed. Please try again."
        ) from None

    return key


def read_item_image(key):
    if not key:
        raise StorageError("Image unavailable.")

    try:
        return storage_bucket().download(key)
    except Exception:
        raise StorageError("Image unavailable.") from None


def delete_item_image(key):
    if not key:
        return True

    try:
        storage_bucket().remove([key])
        return True
    except Exception:
        current_app.logger.warning(
            "Item image cleanup failed."
        )
        return False
