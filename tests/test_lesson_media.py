"""v8.9: built-in lesson videos (YouTube links) and lesson documents (links to the original sites)."""
from sqlalchemy import text

from backend.extensions import db
from backend.models import Lesson, Video, VideoSource
from backend.seed import UNITS, load_library, stored_version, upgrade_library
from backend.seed import media
from backend.services import videos as vs
from conftest import login_as, make_user

ALL_LESSONS = {l["slug"] for u in UNITS for c in u["chapters"] for l in c["lessons"]}


def test_every_lesson_has_videos_and_the_data_is_well_formed():
    assert set(media.LESSON_VIDEOS) == ALL_LESSONS                 # 28 / 28 lessons
    for slug, rows in media.LESSON_VIDEOS.items():
        assert rows, slug
        ids = [r[0] for r in rows]
        assert len(ids) == len(set(ids)), f"duplicate video in {slug}"
        for yt_id, title, key, _note in rows:
            assert vs.YT_ID.match(yt_id) and title and key in media.SOURCES
            assert vs.parse_link(f"https://youtu.be/{yt_id}") == ("youtube", yt_id)
    assert any(k == "driss" for rows in media.LESSON_VIDEOS.values() for *_, k, _n in rows)


def test_upgrade_adds_videos_once_and_never_touches_existing_ones(app):
    with app.app_context():
        load_library()                                             # a v8.8 database: library v2
        db.session.execute(text("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('library_version', '2')"))
        l1 = Lesson.query.filter_by(slug="l1-glycolyse-respiration").one()
        # a professor already attached one of the listed videos, with their own title
        db.session.add(Video(title="Ma vidéo", lesson_id=l1.id, chapter_id=l1.chapter_id, provider="youtube",
                             external_id="cPovgOeJaSo", status="published", author="Prof"))
        # and deleted a lesson: its videos must not come back
        db.session.delete(Lesson.query.filter_by(slug="l28-granitisation").one())
        db.session.commit()
        before_lessons = Lesson.query.count()

        created = upgrade_library()
        expected = media.counts()["videos"] - 1 - len(media.LESSON_VIDEOS["l28-granitisation"])
        subjects = created.pop("subjects")                        # v11: batch 5 = the four new subjects (other units)
        assert created == {"videos": expected}                    # batch 3 only: nothing else re-inserted
        assert stored_version() == 5 and Lesson.query.count() == before_lessons + subjects["lessons"]   # v11: version 5
        mine = Video.query.filter_by(external_id="cPovgOeJaSo", lesson_id=l1.id).all()
        assert len(mine) == 1 and mine[0].title == "Ma vidéo"      # untouched, not duplicated
        v = Video.query.filter_by(external_id="J0ewFaS1EdM", lesson_id=l1.id).one()
        assert v.status == "published" and v.license == "youtube" and not v.allow_download
        assert v.author == "Driss DOTCOM" and v.source.website == "https://www.youtube.com/@driss.dotcom"
        assert v.source_url == "https://www.youtube.com/watch?v=J0ewFaS1EdM"
        assert VideoSource.query.filter_by(name="Driss DOTCOM").count() == 1

        # an admin removes a seeded video: the next start does not bring it back
        db.session.delete(v)
        db.session.commit()
        assert upgrade_library() is None
        assert Video.query.filter_by(external_id="J0ewFaS1EdM", lesson_id=l1.id).first() is None
        # the manual command only fills gaps, never duplicates
        n = media.load_videos()
        assert n == 1 and media.load_videos() == 0


def test_fresh_database_gets_library_and_videos(app):
    with app.app_context():
        created = upgrade_library()
        assert created["lessons"] == len(ALL_LESSONS) and created["videos"] == media.counts()["videos"]
        assert {v.lesson.slug for v in Video.query} == ALL_LESSONS


def test_students_see_lesson_videos_and_documents(app):
    make_user(app, "ali", "student")
    c = login_as(app, "ali")
    with app.app_context():
        upgrade_library()
        l5 = Lesson.query.filter_by(slug="l5-adn-support").one().id
        l9 = Lesson.query.filter_by(slug="l9-techniques-genie-genetique").one().id
    vids = c.get(f"/api/videos?lesson_id={l5}").get_json()["videos"]
    assert [v["author"] for v in vids][:3] == ["Driss DOTCOM"] * 3
    full = c.get(f"/api/videos/{vids[0]['id']}").get_json()["video"]
    assert full["external_id"] == "79zliACixh4" and full["downloadable"] is False
    docs = c.get(f"/api/lessons/{l5}").get_json()["external_documents"]
    assert docs and all(d["url"].startswith("https://") and d["source"] for d in docs)
    assert any(d["kind"] == "exercices" for d in docs)
    g = c.get(f"/api/lessons/{l9}").get_json()["external_documents"]
    assert [d["source"] for d in g] == ["Dyrassa"]


def test_v10_more_exercises_batch_is_insert_only(app):
    """Batch 4 adds 3 exercises per chapter to an older library, once, and keeps staff deletions."""
    from backend.models import Exercise
    from backend.seed import MORE_EXERCISES, load_more_exercises
    with app.app_context():
        load_library(batches=(1, 2))
        before = Exercise.query.count()
        db.session.execute(text("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('library_version', '3')"))
        db.session.commit()
        created = upgrade_library()
        total = sum(len(v) for v in MORE_EXERCISES.values())
        other = created.pop("subjects", {}).get("exercises", 0)   # v11: batch 5 also applies (other subjects)
        assert created == {"exercises": total} and total == 51
        assert Exercise.query.count() == before + total + other
        ex = Exercise.query.filter_by(slug="ex10-c9-khi2").one()
        assert ex.origin == "ai_draft" and not ex.verified and ex.published and ex.correction
        db.session.delete(ex); db.session.commit()
        assert upgrade_library() is None                                   # already at version 4
        assert Exercise.query.filter_by(slug="ex10-c9-khi2").first() is None  # a staff deletion is kept
        assert load_more_exercises() == 1                                  # the explicit "load library" action restores it
