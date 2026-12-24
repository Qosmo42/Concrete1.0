"""Vocabulary coverage of the tech-br pack and disambiguation of overlapping names."""
from __future__ import annotations

from pathlib import Path

import pytest

from vagaxcore import pipeline
from vagaxcore.core.config import load_config, load_pack
from vagaxcore.onboarding.cv_parser import match_cv_against_pack

REPO_ROOT = Path(__file__).resolve().parents[1]


def _cv_skills(text: str) -> list[str]:
    return match_cv_against_pack(text, load_pack("tech-br", packs_dir=REPO_ROOT / "packs"))["skills"]


def _score(skills: list[str], description: str) -> dict:
    cfg = load_config(REPO_ROOT / "examples" / "tech-junior", packs_dir=REPO_ROOT / "packs")
    cfg["candidate"]["skills"] = skills
    job = {
        "id": "j1",
        "title": "Desenvolvedor Backend Júnior",
        "description": description,
        "location": "São Paulo, SP",
    }
    return pipeline.score_all([job], cfg)[0]


@pytest.mark.parametrize(
    ("written", "expected"),
    [
        ("Shodan", "shodan"),
        ("Netcat", "netcat"),
        ("Axur", "axur"),
        ("Prisma Cloud", "prisma cloud"),
        ("CVSS", "cvss"),
        ("Trellix", "trellix"),
        ("Ansible", "ansible"),
        ("Vagrant", "vagrant"),
        ("Molecule", "molecule"),
        ("CloudFront", "cloudfront"),
        ("AWS S3", "s3"),
        ("HashiCorp Vault", "hashicorp vault"),
        ("OpenVPN", "openvpn"),
        ("PowerShell", "powershell"),
        ("n8n", "n8n"),
        ("n8n e Make", "make"),
        ("NestJS", "nestjs"),
        ("Flask", "flask"),
        ("RabbitMQ", "rabbitmq"),
        ("Arquitetura Limpa", "clean architecture"),
        ("Model Context Protocol", "mcp"),
        ("LLMs", "llm"),
        ("Tool Calling", "tool calling"),
        ("Orquestração Multiagente", "orquestração multiagente"),
        ("LangChain", "langchain"),
        ("NIST CSF", "nist"),
        ("CIS Benchmarks", "cis controls"),
        ("Microsoft Entra ID", "entra id"),
        ("FortiGate", "fortinet"),
        ("Zscaler", "zscaler"),
        ("KQL", "kql"),
        ("C++", "c++"),
        ("Kafka", "kafka"),
    ],
)
def test_cv_import_recognizes_common_market_skills(written: str, expected: str) -> None:
    assert expected in _cv_skills(f"Experiência com {written}.")


@pytest.mark.parametrize(
    ("written", "not_a_skill"),
    [
        ("Anthropic API", "rest api"),
        ("React Native", "react"),
        ("SOC 2", "soc"),
        ("Azure AD", "azure"),
        ("Azure Key Vault", "hashicorp vault"),
        ("Prisma Cloud", "prisma orm"),
        ("solutions that make a real impact", "make"),
    ],
)
def test_longer_or_ambiguous_names_are_not_mistaken(written: str, not_a_skill: str) -> None:
    assert not_a_skill not in _cv_skills(f"Experiência com {written}.")


def test_short_name_still_counts_when_also_written_alone() -> None:
    assert {"react", "react native"} <= set(_cv_skills("React e React Native."))


def test_job_requesting_react_native_does_not_cover_react() -> None:
    job = _score(["react"], "Exigimos React Native.")
    assert job["covered_terms"] == []
    assert job["gaps"] == ["react native"]


@pytest.mark.parametrize(("alias", "gap"), [("Postgres", "postgresql"), ("K8s", "kubernetes"), ("Mongo", "mongodb")])
def test_gap_is_found_when_job_uses_an_alias(alias: str, gap: str) -> None:
    assert _score(["figma"], f"Exigimos {alias}.")["gaps"] == [gap]


def test_common_english_words_do_not_become_gaps() -> None:
    assert _score(["figma"], "We make great products and go the extra mile.")["gaps"] == []


@pytest.mark.parametrize(
    ("skill", "requested"),
    [("flask", "python"), ("aws ec2", "aws"), ("openvpn", "vpn"), ("fortinet", "firewall"), ("sql server", "sql")],
)
def test_specific_technology_covers_its_base(skill: str, requested: str) -> None:
    job = _score([skill], f"Exigimos {requested}.")
    assert job["covered_terms"] == [requested]
    assert job["gaps"] == []


def test_base_skill_named_inside_a_member_of_its_family_still_counts() -> None:
    assert _score(["sql"], "Exigimos SQL Server.")["covered_terms"] == ["sql"]


@pytest.mark.parametrize(
    ("written", "expected"),
    [
        ("ISO/IEC 27001", "iso 27001"),
        ("PCI DSS", "pci-dss"),
        ("IPS/IDS", "ids/ips"),
        ("OAuth 2.0", "oauth2"),
        ("OpenID Connect", "oidc"),
        ("análise forense", "dfir"),
        ("firewalls NGFW", "firewall"),
        ("testes de intrusão", "pentest"),
        ("inteligência de ameaças", "threat intelligence"),
        ("desenvolvimento seguro", "secure coding"),
        ("Data Loss Prevention", "dlp"),
        ("análise de logs", "análise de logs"),
        ("playbooks e runbooks", "playbooks"),
        ("regras de detecção", "engenharia de detecção"),
        ("correlação de eventos", "correlação de eventos"),
        ("indicadores de comprometimento", "ioc"),
        ("Cyber Kill Chain", "cyber kill chain"),
        ("análise de malware", "análise de malware"),
        ("princípio do menor privilégio", "menor privilégio"),
        ("programas de conscientização em segurança", "conscientização em segurança"),
        ("criptografia", "criptografia"),
        ("certificados digitais", "pki"),
        ("API Security", "api security"),
        ("SGSI", "sgsi"),
        ("Microsoft Purview", "microsoft purview"),
        ("Conditional Access", "conditional access"),
        ("servidores Windows", "windows"),
    ],
)
def test_cv_import_recognizes_security_requirements(written: str, expected: str) -> None:
    assert expected in _cv_skills(f"Experiência com {written}.")


@pytest.mark.parametrize(
    ("written", "expected"),
    [("CompTIA Security+", "comptia security+"), ("CISSP", "cissp"), ("SC-200", "sc-200"), ("OSCP", "oscp")],
)
def test_cv_import_recognizes_certifications(written: str, expected: str) -> None:
    assert expected in _cv_skills(f"Certificação {written}.")


def test_certification_counts_as_evidence_when_the_profile_has_it() -> None:
    assert _score(["cissp"], "Desejável CISSP.")["covered_terms"] == ["cissp"]


def test_missing_certification_is_not_a_gap() -> None:
    job = _score(["siem"], "Exigimos SIEM. Desejável CISSP, CEH e CompTIA Security+.")
    assert job["covered_terms"] == ["siem"]
    assert job["gaps"] == []


@pytest.mark.parametrize(("written", "expected"), [("ITIL Foundation", "itil"), ("Burp", "burp suite")])
def test_common_short_forms_are_recognized(written: str, expected: str) -> None:
    assert expected in _cv_skills(f"Experiência com {written}.")


@pytest.mark.parametrize(
    ("text", "skill"),
    [
        ("Inteligência Artificial aplicada a processos", "ia"),
        ("Automação com IA", "ia"),
        ("Projetos de AI e LLM", "ia"),
        ("Business Intelligence", "business intelligence"),
        ("Dashboards de BI", "business intelligence"),
        ("Go com Docker", "go"),
        ("Backend em Go e PostgreSQL", "go"),
        ("Microsserviços em Go no Kubernetes", "go"),
    ],
)
def test_resume_import_reads_short_skill_names(text: str, skill: str) -> None:
    assert skill in match_cv_against_pack(text, load_pack("tech-br"))["skills"]


@pytest.mark.parametrize(
    ("text", "skill"),
    [
        ("E aí, vem com a gente? Python e SQL", "ia"),
        ("E ai, se identificou? Vaga com LLM", "ia"),
        ("Goiânia/GO, backend Python com Docker", "go"),
        ("Aparecida de Goiânia - GO. Backend com PostgreSQL", "go"),
        ("Apoio ao go-live do backend em Python", "go"),
        ("Go-to-market e backend em Java", "go"),
    ],
)
def test_ignored_phrases_are_not_skills(text: str, skill: str) -> None:
    pack = load_pack("tech-br")
    pack["keywords"] = {"only": [skill]}
    pack["skill_families"] = {}
    assert skill not in match_cv_against_pack(text, pack)["skills"]


@pytest.mark.parametrize(
    ("written", "expected"),
    [
        ("AWS EC2, S3, Lambda, RDS e API Gateway", "rds"),
        ("AWS EC2, S3, Lambda, RDS e API Gateway", "api gateway"),
        ("Elasticsearch e OpenSearch", "opensearch"),
        ("Microsoft Azure, Azure Functions e Azure DevOps", "azure functions"),
        ("Azure Data Factory e Microsoft Fabric", "microsoft fabric"),
        ("Azure Cosmos DB e Azure OpenAI", "cosmos db"),
        ("Oracle Cloud (OCI), PL/SQL e Oracle APEX", "oci"),
        ("Oracle Cloud (OCI), PL/SQL e Oracle APEX", "oracle apex"),
        ("MCP, RAG, OpenAI API e Gemini API", "openai api"),
        ("MCP, RAG, OpenAI API e Gemini API", "gemini api"),
        ("CrewAI, LlamaIndex, pgvector e Ollama", "crewai"),
        ("CrewAI, LlamaIndex, pgvector e Ollama", "pgvector"),
        ("Langfuse e MLOps", "langfuse"),
        ("Pacote Office, Excel avançado, VBA e Power Query", "pacote office"),
        ("Power BI, DAX, Power Automate e Power Apps", "power apps"),
        ("Power Platform e SharePoint", "power platform"),
        ("OpenAPI (Swagger), gRPC, SQLAlchemy e Pydantic", "openapi"),
        ("Svelte, Vite, Jira, Confluence, SOLID, DDD e TDD", "svelte"),
        ("Svelte, Vite, Jira, Confluence, SOLID, DDD e TDD", "confluence"),
    ],
)
def test_expanded_cloud_ai_office_and_framework_skills(written: str, expected: str) -> None:
    assert expected in _cv_skills(f"Experiência com {written}.")


@pytest.mark.parametrize(
    ("skill", "requested"),
    [
        ("rds", "aws"),
        ("opensearch", "aws"),
        ("azure functions", "azure"),
        ("cosmos db", "azure"),
        ("oci", "oracle"),
        ("pl/sql", "oracle"),
        ("crewai", "agentes de ia"),
        ("pgvector", "vector database"),
        ("power apps", "power platform"),
        ("dax", "power bi"),
        ("excel", "pacote office"),
    ],
)
def test_expanded_skill_families_cover_umbrella(skill: str, requested: str) -> None:
    job = _score([skill], f"Exigimos {requested}.")
    assert requested in job["covered_terms"]
    assert job["gaps"] == []


@pytest.mark.parametrize(
    ("written", "not_a_skill"),
    [
        ("OpenAI API", "rest api"),
        ("Gemini API", "rest api"),
        ("word of mouth and solid teamwork", "word"),
        ("word of mouth and solid teamwork", "solid"),
        ("outlook for the future and fabric of society", "outlook"),
        ("outlook for the future and fabric of society", "fabric"),
        ("glue that holds the team together", "glue"),
    ],
)
def test_expanded_disambiguation_prevents_false_positives(written: str, not_a_skill: str) -> None:
    assert not_a_skill not in _cv_skills(written)


def test_brazil_2026_languages_and_track_queries() -> None:
    assert "assembly" in _cv_skills("Engenharia reversa com Assembly x86 e C++.")
    assert "c/c++" in _cv_skills("Experiência com C/C++ em sistemas críticos.")
    assert "c/c++" in _cv_skills("Programação em Linguagem C e Linux.")
    assert "unity" in _cv_skills("Desenvolvimento de jogos com C# e Unity.")
    assert "unity" not in _cv_skills("We value unity and collaboration across teams.")

    pack = load_pack("tech-br", packs_dir=REPO_ROOT / "packs")
    track_pts = {pair["pt"] for pair in pack["search"]["query_pairs"]["tracks"]}
    assert {
        "desenvolvedor c# .net",
        "desenvolvedor typescript",
        "desenvolvedor php laravel",
        "desenvolvedor golang",
    }.issubset(track_pts)

    assert "agentes de ia" in _cv_skills("Experiência com Agentic AI e orquestração de agentes.")
    assert "governança de dados" in _cv_skills("Projetos de Data Governance e Big Data.")
    assert "ai security" in _cv_skills("Foco em AI/ML Security e prevenção a fraudes.")
    assert "prevenção a fraudes" in _cv_skills("Foco em AI/ML Security e prevenção a fraudes.")


def test_pesquisa_2026_brazil_stacks_and_ai_assistants() -> None:
    cv_text = (
        "Atuação com TOTVS Protheus (ADVPL), Salesforce CRM, Apex, Lightning Web Components (LWC), "
        "Clojure, CodeIgniter, VB.NET, Automation Anywhere, Blue Prism, Claude Code, GitHub Copilot, "
        "Cursor AI, Codex CLI, Gemini Code Assist e Amazon Q Developer."
    )
    found = set(_cv_skills(cv_text))
    assert {
        "advpl",
        "salesforce",
        "apex",
        "salesforce lightning",
        "clojure",
        "codeigniter",
        "vb.net",
        "automation anywhere",
        "blue prism",
        "claude code",
        "github copilot",
        "cursor",
        "codex cli",
        "gemini code assist",
        "amazon q developer",
    }.issubset(found)

    # Disambiguation: Oracle APEX != Salesforce apex; SQL cursor != Cursor AI
    assert "apex" not in _cv_skills("Desenvolvimento com Oracle APEX e PL/SQL.")
    assert "cursor" not in _cv_skills("Declaração de cursor em SQL Server.")
    assert "copilot" not in _cv_skills("Atuação como copilot de projetos.")

    # Skill family coverage
    assert "rpa" in _score(["automation anywhere"], "Exigimos RPA.")["covered_terms"]
    assert "salesforce" in _score(["lwc"], "Exigimos Salesforce.")["covered_terms"]
    assert "php" in _score(["codeigniter"], "Exigimos PHP.")["covered_terms"]
    assert "assistentes de ia" in _score(["claude code"], "Desejável assistentes de IA.")["covered_terms"]
