"""Marshmallow request validation schemas for all API endpoints."""

from __future__ import annotations

from typing import Any, Tuple

from marshmallow import Schema, ValidationError, fields, validate, validates_schema


def validate_payload(schema: Schema, payload: Any) -> Tuple[dict | None, dict | None]:
    """Validate JSON dict against a Marshmallow schema. Returns (clean_data, errors)."""
    if not isinstance(payload, dict):
        return None, {"_schema": ["Request body must be a JSON object."]}
    try:
        return schema.load(payload), None
    except ValidationError as exc:
        return None, exc.messages


class RegisterSchema(Schema):
    full_name = fields.Str(required=True, validate=validate.Length(min=2, max=120))
    email = fields.Email(required=True)
    phone = fields.Str(required=True, validate=validate.Length(min=7, max=20))
    password = fields.Str(required=True, validate=validate.Length(min=8, max=128))
    confirm_password = fields.Str(required=True)
    # Explicitly disallow "admin" through public registration!
    role = fields.Str(
        required=True,
        validate=validate.OneOf(["captain", "player", "coach"]),
    )

    @validates_schema
    def check_passwords_match(self, data: dict, **kwargs: Any) -> None:
        if data.get("password") != data.get("confirm_password"):
            raise ValidationError({"confirm_password": ["Passwords do not match."]})


class LoginSchema(Schema):
    email = fields.Email(required=True)
    password = fields.Str(required=True, validate=validate.Length(min=1))


class VerifyEmailSchema(Schema):
    token = fields.Str(required=True, validate=validate.Length(min=10))


class ResendVerificationSchema(Schema):
    email = fields.Email(required=True)


class ForgotPasswordSchema(Schema):
    email = fields.Email(required=True)


class ResetPasswordSchema(Schema):
    token = fields.Str(required=True, validate=validate.Length(min=10))
    new_password = fields.Str(required=True, validate=validate.Length(min=8, max=128))
    confirm_password = fields.Str(required=True)

    @validates_schema
    def check_match(self, data: dict, **kwargs: Any) -> None:
        if data.get("new_password") != data.get("confirm_password"):
            raise ValidationError({"confirm_password": ["Passwords do not match."]})


class ChangePasswordSchema(Schema):
    current_password = fields.Str(required=True)
    new_password = fields.Str(required=True, validate=validate.Length(min=8, max=128))
    confirm_password = fields.Str(required=True)

    @validates_schema
    def check_match(self, data: dict, **kwargs: Any) -> None:
        if data.get("new_password") != data.get("confirm_password"):
            raise ValidationError({"confirm_password": ["Passwords do not match."]})


class UpdateProfileSchema(Schema):
    full_name = fields.Str(validate=validate.Length(min=2, max=120))
    phone = fields.Str(validate=validate.Length(min=7, max=20))
    profile_image_url = fields.Str(allow_none=True, validate=validate.Length(max=500))


class CreateTeamSchema(Schema):
    name = fields.Str(required=True, validate=validate.Length(min=2, max=100))
    description = fields.Str(load_default="", validate=validate.Length(max=500))


class CreateInvitationSchema(Schema):
    team_id = fields.Str(required=True)
    expires_in_hours = fields.Int(load_default=72, validate=validate.Range(min=1, max=720))
    max_uses = fields.Int(load_default=10, validate=validate.Range(min=1, max=500))


class JoinTeamSchema(Schema):
    code = fields.Str(load_default=None)
    token = fields.Str(load_default=None)

    @validates_schema
    def require_code_or_token(self, data: dict, **kwargs: Any) -> None:
        if not (data.get("code") or data.get("token")):
            raise ValidationError("Either 'code' or 'token' is required.")


class AnalyzeRequestSchema(Schema):
    city = fields.Str(load_default="Coimbatore", validate=validate.Length(min=1, max=100))
    latitude = fields.Float(required=True, validate=validate.Range(min=-90.0, max=90.0))
    longitude = fields.Float(required=True, validate=validate.Range(min=-180.0, max=180.0))
    practice_date = fields.Str(required=True)  # YYYY-MM-DD
    start_time = fields.Str(required=True)     # HH:MM
    end_time = fields.Str(required=True)       # HH:MM
    ground_ids = fields.List(fields.Str(), load_default=None, allow_none=True)
    data_mode = fields.Str(
        load_default=None,
        allow_none=True,
        validate=validate.OneOf(["auto", "live", "simulation"]),
    )


class SelectGroundSchema(Schema):
    analysis_run_id = fields.Str(required=True)
    ground_id = fields.Str(required=True)


class CreatePracticePlanSchema(Schema):
    team_id = fields.Str(load_default=None, allow_none=True)
    analysis_run_id = fields.Str(required=True)
    ground_id = fields.Str(required=True)
    practice_date = fields.Str(required=True)
    start_time = fields.Str(required=True)
    end_time = fields.Str(required=True)
    captain_message = fields.Str(load_default="", validate=validate.Length(max=1000))


class UpdatePracticePlanSchema(Schema):
    practice_date = fields.Str()
    start_time = fields.Str()
    end_time = fields.Str()
    captain_message = fields.Str(validate=validate.Length(max=1000))
    status = fields.Str(validate=validate.OneOf(["draft", "scheduled", "shared", "cancelled"]))


class SharePracticePlanSchema(Schema):
    team_id = fields.Str(required=True)
    captain_message = fields.Str(load_default="", validate=validate.Length(max=1000))


class SendMessageSchema(Schema):
    content = fields.Str(required=True, validate=validate.Length(min=1, max=2000))
    message_type = fields.Str(
        load_default="general",
        validate=validate.OneOf(["general", "practice_plan", "system"]),
    )


class AdminUserStatusSchema(Schema):
    status = fields.Str(required=True, validate=validate.OneOf(["active", "inactive", "suspended"]))
    reason = fields.Str(load_default="", validate=validate.Length(max=300))


class GroundCreateSchema(Schema):
    ground_id = fields.Str(load_default=None, allow_none=True, validate=validate.Length(max=64))
    name = fields.Str(required=True, validate=validate.Length(min=2, max=150))
    city = fields.Str(required=True, validate=validate.Length(min=2, max=100))
    latitude = fields.Float(required=True, validate=validate.Range(min=-90.0, max=90.0))
    longitude = fields.Float(required=True, validate=validate.Range(min=-180.0, max=180.0))
    surface_type = fields.Str(load_default="turf", validate=validate.Length(max=50))
    ground_type = fields.Str(load_default="urban_institutional", validate=validate.Length(max=50))
    land_use_profile = fields.Dict(keys=fields.Str(), values=fields.Float(), load_default=None, allow_none=True)


class GroundUpdateSchema(Schema):
    name = fields.Str(validate=validate.Length(min=2, max=150))
    city = fields.Str(validate=validate.Length(min=2, max=100))
    latitude = fields.Float(validate=validate.Range(min=-90.0, max=90.0))
    longitude = fields.Float(validate=validate.Range(min=-180.0, max=180.0))
    surface_type = fields.Str(validate=validate.Length(max=50))
    ground_type = fields.Str(validate=validate.Length(max=50))
    land_use_profile = fields.Dict(keys=fields.Str(), values=fields.Float(), allow_none=True)


class GroundStatusSchema(Schema):
    is_active = fields.Bool(required=True)
