"""Preflight and transfer legacy MQTT entity registry entries in place."""

from homeassistant.components import mqtt
from homeassistant.exceptions import (
    ConfigEntryError,
    ConfigValidationError,
    HomeAssistantError,
)
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity import entity_sources
from homeassistant.helpers.reload import async_integration_yaml_config

from .const import CHANNELS, CONF_MIGRATE_YAML, CONF_TOPIC_PREFIX, CONF_UID, DOMAIN
from .sensor import DIAGNOSTIC_SENSORS, ENERGY_SENSORS


async def async_preflight(hass, entry, uid):
    """Also block disabled YAML entities and YAML pending its next reload."""
    transfers, new_entities = _preflight(hass, entry, uid)
    if not transfers:
        return transfers, new_entities
    try:
        config = await async_integration_yaml_config(
            hass, mqtt.DOMAIN, raise_on_failure=True
        )
    except ConfigValidationError as err:
        raise ConfigEntryError(
            "Unable to verify legacy MQTT YAML before DC1 migration"
        ) from err

    # Registry ownership may have changed while HA read and validated YAML.
    transfers, new_entities = _preflight(hass, entry, uid)
    candidates = {(old.domain, old.unique_id) for old, _ in transfers}
    candidates.update((old.domain, new_id) for old, new_id in transfers)
    candidate_ids = {old.entity_id for old, _ in transfers}
    topic_base = f"{entry.data[CONF_TOPIC_PREFIX]}/{entry.data[CONF_UID]}/"
    conflicts = []
    for platform in config.get(mqtt.DOMAIN, []):
        for domain, entities in platform.items():
            if domain not in {"sensor", "switch"}:
                continue
            for entity in entities:
                if (
                    (domain, entity.get("unique_id")) in candidates
                    or entity.get("default_entity_id") in candidate_ids
                    or any(
                        isinstance(topic := entity.get(key), str)
                        and topic.startswith(topic_base)
                        for key in ("state_topic", "command_topic")
                    )
                ):
                    conflicts.append(
                        entity.get("unique_id") or entity.get("name") or domain
                    )
    if conflicts:
        raise ConfigEntryError(
            f"DC1 entity migration blocked. Still configured in MQTT YAML: {', '.join(conflicts)}"
        )
    return transfers, new_entities


def _preflight(hass, entry, uid):
    """Check every entity before changing any registry entry."""
    registry = er.async_get(hass)
    sources = entity_sources(hass)
    targets = [
        (
            "switch",
            f"switch.{uid}_switch_{channel}",
            f"{uid}_sw_{channel:02d}",
            True,
            True,
        )
        for channel in CHANNELS
    ] + [
        (
            "sensor",
            f"sensor.{uid}_{desc.suffix}",
            f"{uid}_sensor_{desc.key}",
            legacy,
            desc.entity_registry_enabled_default,
        )
        for descriptions, legacy in (
            (ENERGY_SENSORS, True),
            (DIAGNOSTIC_SENSORS, False),
        )
        for desc in descriptions
    ]
    expected_uids = {unique_id.lower() for _, _, unique_id, _, _ in targets}
    transfers = []
    new_entities = []
    conflicts = []
    selected = set()

    for domain, canonical_id, unique_id, legacy, enabled in targets:
        canonical = registry.async_get(canonical_id)
        current_id = registry.async_get_entity_id(domain, DOMAIN, unique_id)
        legacy_id = (
            registry.async_get_entity_id(domain, mqtt.DOMAIN, unique_id)
            if legacy
            else None
        )
        if current_id:
            current = registry.async_get(current_id)
            if (
                current.config_entry_id != entry.entry_id
                or (canonical is not None and canonical.entity_id != current_id)
                or legacy_id is not None
                or current_id in sources
                or _has_live_state(hass, current_id)
                or _has_live_state(hass, canonical_id)
                or canonical_id in sources
            ):
                conflicts.append(
                    f"{canonical_id}: conflicting current owner or legacy entry"
                )
            continue

        if legacy_id and canonical is not None and canonical.entity_id != legacy_id:
            conflicts.append(
                f"{canonical_id}: canonical ID and legacy unique ID disagree"
            )
            continue
        candidate = registry.async_get(legacy_id) if legacy_id else canonical
        if (
            canonical_id in sources
            or _has_live_state(hass, canonical_id)
            or (
                candidate is not None
                and (
                    candidate.entity_id in sources
                    or _has_live_state(hass, candidate.entity_id)
                )
            )
        ):
            conflicts.append(f"{canonical_id}: an entity is still live")
            continue
        if candidate is None:
            if (
                registry.async_get_available_entity_id(
                    domain, canonical_id.split(".", 1)[1]
                )
                != canonical_id
            ):
                conflicts.append(f"{canonical_id}: canonical ID is reserved")
            else:
                new_entities.append(
                    (domain, canonical_id.split(".", 1)[1], unique_id, enabled)
                )
            continue
        if (
            not legacy
            or candidate.platform != mqtt.DOMAIN
            or candidate.config_subentry_id
        ):
            conflicts.append(
                f"{canonical_id}: occupied by {candidate.platform} or MQTT subentry"
            )
            continue
        if candidate.unique_id != unique_id and (
            candidate.unique_id.lower() in expected_uids
            or not candidate.unique_id.lower().startswith(f"{uid}_")
        ):
            conflicts.append(f"{canonical_id}: other device or channel claims this ID")
            continue
        if candidate.config_entry_id:
            owner = hass.config_entries.async_get_entry(candidate.config_entry_id)
            if owner is not None and (
                owner.domain != mqtt.DOMAIN or not entry.data.get(CONF_MIGRATE_YAML)
            ):
                conflicts.append(
                    f"{canonical_id}: registry entry belongs to an existing config entry"
                )
                continue
        if candidate.entity_id in selected:
            conflicts.append(f"{canonical_id}: duplicate migration candidate")
            continue
        selected.add(candidate.entity_id)
        transfers.append((candidate, unique_id))

    if conflicts:
        raise ConfigEntryError("DC1 entity migration blocked. " + ". ".join(conflicts))
    return transfers, new_entities


def _has_live_state(hass, entity_id):
    state = hass.states.get(entity_id)
    return state is not None and not state.attributes.get("restored")


def apply_registry_plan(hass, entry, device_id, transfers, new_entities):
    """Transfer legacy rows and reserve new IDs before forwarding platforms."""
    registry = er.async_get(hass)
    transferred = []
    try:
        for old, unique_id in transfers:
            updates = {"new_unique_id": unique_id} if old.unique_id != unique_id else {}
            registry.async_update_entity_platform(
                old.entity_id,
                DOMAIN,
                new_config_entry_id=entry.entry_id,
                new_config_subentry_id=None,
                new_device_id=device_id,
                **updates,
            )
            transferred.append((old, unique_id))
    except (ValueError, TypeError, HomeAssistantError) as err:
        for old, unique_id in reversed(transferred):
            updates = (
                {"new_unique_id": old.unique_id} if old.unique_id != unique_id else {}
            )
            registry.async_update_entity_platform(
                old.entity_id,
                old.platform,
                new_config_entry_id=old.config_entry_id,
                new_config_subentry_id=old.config_subentry_id,
                new_device_id=old.device_id,
                **updates,
            )
        raise ConfigEntryError(f"DC1 entity registry transfer failed: {err}") from err

    # Register the IDs in the same event-loop turn as preflight. Platform
    # setup adds entity metadata later and cannot silently allocate a suffix.
    for domain, object_id, unique_id, enabled in new_entities:
        registry.async_get_or_create(
            domain,
            DOMAIN,
            unique_id,
            config_entry=entry,
            device_id=device_id,
            suggested_object_id=object_id,
            disabled_by=None if enabled else er.RegistryEntryDisabler.INTEGRATION,
        )
