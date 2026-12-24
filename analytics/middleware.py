"""Security headers, API response timing, and JSON error handling for /api/* routes."""
import logging
import time

from django.core.exceptions import PermissionDenied
from django.http import Http404, JsonResponse

log = logging.getLogger(__name__)

CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; "
       "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'")


class SecurityHeadersMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        t0 = time.perf_counter()
        response = self.get_response(request)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        response.headers.setdefault("X-Response-Time-Ms", f"{elapsed_ms:.1f}")
        if not request.path.startswith("/admin/"):
            response.headers.setdefault("Content-Security-Policy", CSP)
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        return response

    def process_exception(self, request, exception):
        if request.path.startswith("/api/"):
            if isinstance(exception, Http404):
                return JsonResponse({"error": str(exception) or "Not found"}, status=404)
            if isinstance(exception, PermissionDenied):
                return JsonResponse({"error": str(exception) or "Forbidden"}, status=403)
            log.exception("Unhandled API exception on %s", request.path)
            return JsonResponse(
                {"error": f"Server error: {exception.__class__.__name__}"},
                status=500,
            )
        return None
