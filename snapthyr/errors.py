"""Exception hierarchy shared by all Snapthyr components."""


class SnapthyrError(Exception):
    """Base class for all Snapthyr errors."""


class AccessDenied(SnapthyrError):
    """Raised when a request is refused by bucket policy, IAM role or Object Lock."""


class NoSuchKey(SnapthyrError):
    pass


class RetentionActive(AccessDenied):
    """Object version is protected by Object Lock until retention expires."""


class MFARequired(AccessDenied):
    pass


class IntegrityError(SnapthyrError):
    """Authentication tag, fingerprint or checksum mismatch (tampering/corruption)."""


class KeyDisabled(SnapthyrError):
    """The customer master key is disabled (owner kill switch)."""


class ArchivedObject(SnapthyrError):
    """Object is in an archival class and has not been restored (thawed) yet."""


class UploadFailed(SnapthyrError):
    pass


class FailoverError(SnapthyrError):
    pass


class ServiceUnavailable(SnapthyrError):
    """Region or service is not reachable (used to simulate a regional outage)."""
