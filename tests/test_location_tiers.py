from __future__ import annotations

from vagaxcore.core import location_tiers


def test_location_tiers_sao_paulo() -> None:
    priority = {
        "region_label": "São Paulo e região metropolitana",
        "region_cities": ["sao paulo", "osasco", "barueri"],
        "state_code": "sp",
        "state_name": "São Paulo",
        "state_label": "São Paulo (interior)",
        "state_cities": ["campinas"],
    }
    assert location_tiers.classify({"location": "Osasco, SP", "modality": "presencial"}, priority) == ("region", 20)
    assert location_tiers.classify({"location": "Campinas, SP", "modality": "hibrido"}, priority) == ("state", 15)
    assert location_tiers.classify({"location": "Curitiba, PR", "modality": "remoto"}, priority) == ("remote", 20)
    assert location_tiers.classify({"location": "Curitiba, PR", "modality": "presencial"}, priority) == ("country", 8)
    assert location_tiers.classify({"location": "Lisbon, Portugal", "modality": "remote"}, priority) == ("international", 3)
    assert location_tiers.classify({"location": "Brasil", "modality": ""}, priority) == ("unknown", 5)

    labels = location_tiers.tier_labels(priority)
    assert "São Paulo" in labels["region"]
    assert "Curitiba" not in labels["region"]


def test_location_tiers_belo_horizonte_and_state_collision() -> None:
    priority = {
        "region_label": "Belo Horizonte e região metropolitana",
        "region_cities": ["belo horizonte", "betim", "contagem"],
        "state_code": "mg",
        "state_name": "Minas Gerais",
        "state_cities": ["uberlandia"],
    }
    assert location_tiers.classify({"location": "Belo Horizonte, MG"}, priority) == ("region", 20)
    assert location_tiers.classify({"location": "Uberlândia, MG"}, priority) == ("state", 15)
    # Same city name in another state must NOT match region.
    assert location_tiers.classify({"location": "Betim, RJ"}, priority) == ("country", 8)
    # Preposition 'para' should not trigger Pará collision.
    assert location_tiers.classify({"location": "Vaga para Belo Horizonte, MG"}, priority) == ("region", 20)
    assert location_tiers.classify({"location": "Belém, Pará"}, priority) == ("country", 8)
