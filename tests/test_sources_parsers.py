from __future__ import annotations

from unittest.mock import MagicMock

from vagaxcore.sources import (
    catho,
    gupy,
    jobspy_boards,
    linkedin_posts,
    linkedin_public,
    meuhome,
    programathor,
    quickin,
    solides,
)


def test_gupy_fetch_supports_type_sweeps() -> None:
    calls = []

    def fake_get(url, params=None, headers=None, timeout=None):
        calls.append(params)
        resp = MagicMock()
        resp.raise_for_status.return_value = None
        if params.get("type") == "vacancy_type_internship":
            resp.json.return_value = {
                "data": [
                    {
                        "id": 999,
                        "name": "Estágio em Engenharia de Software",
                        "careerPageName": "Acme Tech",
                        "city": "Belo Horizonte",
                        "state": "MG",
                        "workplaceType": "remote",
                        "type": "vacancy_type_internship",
                        "publishedDate": "2026-12-19T10:00:00Z",
                        "applicationDeadline": "2026-12-30",
                    }
                ],
                "pagination": {"total": 1},
            }
        else:
            resp.json.return_value = {"data": [], "pagination": {"total": 0}}
        return resp

    cfg = {
        "search": {"queries": []},
        "sources": {"gupy": {"max_pages": 1, "type_sweeps": ["vacancy_type_internship"]}},
    }
    jobs = gupy.fetch(cfg, get=fake_get, sleep=lambda _: None)
    assert len(jobs) == 1
    assert jobs[0]["id"] == "gupy_999"
    assert jobs[0]["job_type"] == "vacancy_type_internship"
    assert jobs[0]["requisition_source"] == "Gupy"
    assert jobs[0]["deadline"] == "2026-12-30"
    assert any(p.get("type") == "vacancy_type_internship" for p in calls)


def test_solides_to_job() -> None:
    job = solides.to_job({
        "id": "42",
        "titulo": "Estágio Backend",
        "empresa": "NovaTech",
        "local": "São Paulo/SP",
        "modalidade": "remoto",
        "contrato": "Estágio",
        "publicado_em": "2026-12-19",
        "link_candidatura": "https://vagas.solides.com.br/vaga/42?utm=x",
        "descricao": "Python e SQL.",
    })
    assert job["id"] == "solides_42"
    assert job["job_type"] == "vacancy_type_internship"
    assert job["url"] == "https://vagas.solides.com.br/vaga/42"


def test_linkedin_public_parsers() -> None:
    html = (
        '<div data-entity-urn="urn:li:jobPosting:777">'
        '<h3 class="base-search-card__title">Software Engineer Jr</h3>'
        '<h4 class="base-search-card__subtitle">Acme</h4>'
        '<span class="job-search-card__location">São Paulo, BR</span>'
        '<a class="base-card__full-link" href="https://www.linkedin.com/jobs/view/777?tracking=1"></a>'
        '<time datetime="2026-12-18"></time>'
        "</div>"
    )
    cards = linkedin_public.parse_cards(html)
    assert len(cards) == 1
    assert cards[0]["id"] == "linkedin_777"
    assert cards[0]["posted_at"] == "2026-12-18"
    assert linkedin_public.parse_applicants("Over 200 applicants") == "mais de 200"


def test_catho_programathor_meuhome_quickin_and_jobspy() -> None:
    catho_html = (
        '<script type="application/ld+json">'
        '{"@type":"JobPosting","description":"Python e Docker","hiringOrganization":{"name":"Acme"},'
        '"datePosted":"2026-12-15","validThrough":"2026-12-28"}'
        "</script>"
    )
    detail = catho.parse_detail(catho_html)
    assert detail and detail["deadline"] == "2026-12-28"

    pt_html = (
        '<a href="/jobs/1234-dev-python"><h3>Dev Python Jr</h3>'
        '<div class="cell-list-content-icon"><span>Acme</span><span>Remoto</span></div></a>'
    )
    pt_jobs = programathor.parse_page(pt_html)
    assert len(pt_jobs) == 1 and pt_jobs[0]["modality"] == "remoto"

    mh_html = '<a href="/vagas/dev-jr"><h3>Dev Jr</h3><span>Acme</span><span>há 2 dias</span><span>·</span><span>Remoto</span></a>'
    mh_jobs = meuhome.parse_cards(mh_html, "Tecnologia")
    assert len(mh_jobs) == 1 and mh_jobs[0]["source"] == "MeuHome"

    xml = (
        "<sitemapindex><sitemap><loc>https://jobs.quickin.io/sitemaps/acme-jobs.xml</loc></sitemap>"
        "<sitemap><loc>https://jobs.quickin.io/sitemaps/demo-jobs.xml</loc></sitemap></sitemapindex>"
    )
    assert quickin.parse_index(xml) == ["https://jobs.quickin.io/sitemaps/acme-jobs.xml"]

    # JobSpy must not blindly trust is_remote.
    row = {
        "id": "in-abc",
        "title": "Analista de Sistemas",
        "company": "Corp",
        "location": "São Paulo, Brazil",
        "is_remote": True,
        "description": "Atividades em ERP.",
        "job_url": "https://br.indeed.com/viewjob?jk=abc",
        "date_posted": "2026-12-18",
    }
    js_job = jobspy_boards.to_job(row, "indeed", tags={})
    assert js_job is not None and js_job["modality"] == ""


def test_linkedin_posts_skips_cleanly_without_byok_key() -> None:
    jobs = linkedin_posts.fetch({"sources": {"linkedin_posts": {"enabled": True}}}, env={})
    assert jobs == []
    assert linkedin_posts.LAST_STATS["status"] == "skipped"


def test_linkedin_public_extract_apply_url_parses_comments_without_regex() -> None:
    from bs4 import BeautifulSoup

    standard = BeautifulSoup(
        '<code id="applyUrl"><!--"https://empresa.gupy.io/job/123"--></code>',
        "html.parser",
    )
    assert linkedin_public.extract_apply_url(standard) == "https://empresa.gupy.io/job/123"

    bang_close = BeautifulSoup(
        '<code id="applyUrl"><!--"https://empresa.gupy.io/job/456"--!></code>',
        "html.parser",
    )
    assert linkedin_public.extract_apply_url(bang_close) == "https://empresa.gupy.io/job/456"

    plain = BeautifulSoup(
        '<code id="applyUrl">"https://empresa.gupy.io/job/789"</code>',
        "html.parser",
    )
    assert linkedin_public.extract_apply_url(plain) == "https://empresa.gupy.io/job/789"
