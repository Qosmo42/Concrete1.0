from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from . import skills
from .models import Analysis


class ExtractSkillsTests(TestCase):
    def test_extracts_basic_skills(self):
        found = skills.extract_skills(
            "Skills: Python, HTML, CSS, JavaScript, SQL, MySQL, Git"
        )
        self.assertEqual(
            found, {"Python", "HTML", "CSS", "JavaScript", "SQL", "MySQL", "Git"}
        )

    def test_aliases_map_to_canonical_names(self):
        found = skills.extract_skills("I use JS, postgres and nodejs daily")
        self.assertIn("JavaScript", found)
        self.assertIn("PostgreSQL", found)
        self.assertIn("Node.js", found)

    def test_java_does_not_match_inside_javascript(self):
        found = skills.extract_skills("JavaScript developer")
        self.assertIn("JavaScript", found)
        self.assertNotIn("Java", found)

    def test_symbol_skills(self):
        found = skills.extract_skills("C++, C# and .NET experience")
        self.assertIn("C++", found)
        self.assertIn("C#", found)
        self.assertIn(".NET", found)

    def test_empty_text(self):
        self.assertEqual(skills.extract_skills(""), set())
        self.assertEqual(skills.extract_skills(None), set())


class AnalyseTests(TestCase):
    RESUME = "Python Django HTML CSS JavaScript SQL MySQL Git Excel"
    JOB = "We need HTML, CSS, JavaScript, React and Git experience."

    def test_score_matched_missing_extra(self):
        result = skills.analyse(self.RESUME, self.JOB)
        self.assertEqual(result["score"], 80)  # 4 of 5 job skills
        self.assertEqual(result["matched"], ["CSS", "Git", "HTML", "JavaScript"])
        self.assertEqual(result["missing"], ["React"])
        self.assertIn("Python", result["extra"])
        self.assertIn("Django", result["extra"])

    def test_perfect_match(self):
        result = skills.analyse("Python SQL", "Python and SQL required")
        self.assertEqual(result["score"], 100)
        self.assertEqual(result["missing"], [])

    def test_no_job_skills_scores_zero_with_suggestion(self):
        result = skills.analyse(self.RESUME, "We are hiring a nice person.")
        self.assertEqual(result["score"], 0)
        self.assertTrue(result["suggestions"])

    def test_suggestions_mention_missing_skills(self):
        result = skills.analyse(self.RESUME, self.JOB)
        joined = " ".join(result["suggestions"])
        self.assertIn("React", joined)


class ViewTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("mayur", password="test-pass-123")

    def test_dashboard_requires_login(self):
        response = self.client.get(reverse("dashboard"))
        self.assertEqual(response.status_code, 302)
        self.assertIn("/accounts/login/", response.url)

    def test_register_creates_account_and_logs_in(self):
        response = self.client.post(
            reverse("register"),
            {
                "username": "newuser",
                "email": "new@example.com",
                "password1": "Str0ng!Pass99",
                "password2": "Str0ng!Pass99",
            },
        )
        self.assertRedirects(response, reverse("dashboard"))
        self.assertTrue(User.objects.filter(username="newuser").exists())

    def test_full_analysis_flow_with_pasted_text(self):
        self.client.force_login(self.user)
        response = self.client.post(
            reverse("analyse"),
            {
                "job_title": "Front-End Developer Intern",
                "resume_text": "Mayur: Python HTML CSS JavaScript SQL Git",
                "job_description": "HTML CSS JavaScript React Git required",
            },
        )
        analysis = Analysis.objects.get(user=self.user)
        self.assertRedirects(
            response, reverse("analysis_detail", args=[analysis.pk])
        )
        self.assertEqual(analysis.score, 80)
        self.assertEqual(analysis.missing_skills, ["React"])

        detail = self.client.get(reverse("analysis_detail", args=[analysis.pk]))
        self.assertContains(detail, "80%")
        self.assertContains(detail, "React")

    def test_users_cannot_see_each_others_analyses(self):
        other = User.objects.create_user("other", password="test-pass-123")
        analysis = Analysis.objects.create(
            user=other, resume_text="Python", job_description="Python", score=100
        )
        self.client.force_login(self.user)
        response = self.client.get(reverse("analysis_detail", args=[analysis.pk]))
        self.assertEqual(response.status_code, 404)
