import base64
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote, urlsplit

from .config import MediaError, task_reference
from .transport import HttpClient, multipart


class OpenAICompatibleProvider:
    """OpenAI Images plus async video; profile options describe the wire format."""

    def __init__(self, config):
        self.config = config
        self.http = HttpClient(config)

    def models(self):
        data = self.http.request("GET", "/models")
        if not isinstance(data.get("data"), list):
            raise MediaError("Model response is missing data[]")
        return [item["id"] for item in data["data"] if isinstance(item, dict) and "id" in item]

    def reference_url(self, reference):
        if isinstance(reference, str):
            return reference
        endpoint = self.config.get("upload_image_path")
        if not endpoint:
            raise MediaError("This profile requires an HTTPS reference image URL; no upload endpoint is configured")
        result = self.http.request("POST", endpoint, form=multipart({}, [("file", reference)]))
        # Flatkey CLI 0.3.5 returns a signed_url; some compatible gateways wrap it in data.
        data = result.get("data", result)
        url = (data.get("signed_url") or data.get("signedUrl") or data.get("url")) if isinstance(data, dict) else None
        if not isinstance(url, str) or not url.startswith("https://"):
            raise MediaError("Image upload did not return an HTTPS signed_url or url")
        return url

    def create_video(self, task, root):
        options = self.config["video"]
        reference = task_reference(task, root)
        ref_url = self.reference_url(reference) if reference else None
        payload = dict(options.get("parameters", {}))
        payload.update(model=task["model"], duration=task["duration"])
        if options["request_format"] == "prompt-images":
            payload["prompt"] = task["prompt"]
            if ref_url:
                payload["images"] = [ref_url]
        else:
            payload["content"] = [{"type": "text", "text": task["prompt"]}]
            if ref_url:
                payload["content"].append({"type": "image_url", "image_url": {"url": ref_url},
                                           "role": options.get("reference_role", "reference_image")})
        if options.get("send_resolution") and task.get("resolution"):
            payload["resolution"] = task["resolution"]
        if options.get("send_ratio") and task.get("ratio"):
            payload[options.get("ratio_field", "ratio")] = task["ratio"]
        result = self.http.request("POST", options["create_path"], payload)
        nested = result.get("data") if isinstance(result.get("data"), dict) else {}
        task_id = result.get("id") or result.get("task_id") or result.get("taskId") or nested.get("id") or nested.get("task_id")
        if not isinstance(task_id, str) or not task_id:
            raise MediaError("Video creation response is missing a task ID; check the console before trying again")
        return task_id

    def video_status(self, task_id):
        template = self.config["video"].get("status_path", "/videos/{id}")
        result = self.http.request("GET", template.format(id=quote(task_id, safe="")))
        status = result.get("status")
        if status not in ("queued", "pending", "in_progress", "processing", "completed", "succeeded", "failed", "cancelled", "canceled"):
            raise MediaError("Video response has an unsupported task status")
        return result

    def save_video(self, task_id, result, output):
        metadata = result.get("metadata") or {}
        url = metadata.get("url") if isinstance(metadata, dict) else None
        if not url:
            path = self.config["video"].get("content_path", "/videos/{id}/content")
            url = self.http.url(path.format(id=quote(task_id, safe="")))
        self.http.download(url, output)

    def create_image(self, task, root, output):
        options = self.config["image"]
        payload = dict(options.get("parameters", {}))
        payload.update(model=task["model"], prompt=task["prompt"], n=1,
                       size=task.get("size", options.get("size", "1024x1024")),
                       quality=task.get("quality", options.get("quality", "high")))
        reference = task_reference(task, root)
        if reference and options.get("edit_format", "multipart") == "json-images":
            payload["images"] = [{"image_url": self.reference_url(reference)}]
            result = self.http.request("POST", options.get("edit_path", "/images/edits"), payload)
        elif reference:
            with TemporaryDirectory() as temp:
                if isinstance(reference, str):
                    suffix = Path(urlsplit(reference).path).suffix.lower()
                    if suffix not in (".png", ".jpg", ".jpeg", ".webp"):
                        raise MediaError("Remote image edit input needs a PNG/JPEG/WebP filename or a local file")
                    path = Path(temp) / ("reference" + suffix)
                    self.http.download(reference, path)
                else:
                    path = reference
                fields = {key: str(value).lower() if isinstance(value, bool) else str(value) for key, value in payload.items()}
                result = self.http.request("POST", options.get("edit_path", "/images/edits"),
                                           form=multipart(fields, [("image", path)]))
        else:
            result = self.http.request("POST", options.get("create_path", "/images/generations"), payload)
        data = result.get("data")
        if not isinstance(data, list) or len(data) != 1 or not isinstance(data[0], dict):
            raise MediaError("Image response must contain one image in data[]")
        image = data[0]
        if image.get("b64_json"):
            try:
                content = base64.b64decode(image["b64_json"], validate=True)
            except (ValueError, TypeError):
                raise MediaError("Image response contains invalid base64") from None
            if not content:
                raise MediaError("Image response is empty")
            if not content.startswith(b"\x89PNG\r\n\x1a\n"):
                raise MediaError("Provider did not return the requested PNG image")
            output = Path(output)
            output.parent.mkdir(parents=True, exist_ok=True)
            temp = output.with_suffix(output.suffix + ".part")
            temp.write_bytes(content)
            temp.replace(output)
        elif image.get("url"):
            self.http.download(image["url"], output)
            with Path(output).open("rb") as source:
                valid = source.read(8) == b"\x89PNG\r\n\x1a\n"
            if not valid:
                Path(output).unlink()
                raise MediaError("Provider did not return the requested PNG image")
        else:
            raise MediaError("Image response contains neither b64_json nor url")
        return result.get("usage")
