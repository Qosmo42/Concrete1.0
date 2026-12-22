from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase
from django.urls import reverse

from apps.audit_logs.models import AuditLog
from apps.departments.models import Department
from apps.institutes.models import (
    Institute,
    InstituteRegistrationRequest,
    InstituteSubscription,
)
from apps.notifications.models import Notification

User = get_user_model()


class EduSphereERPWorkflowTests(TestCase):
    def setUp(self):
        self.owner_password = "OwnerStrong!Pass2026"
        self.owner = User.objects.create_user(
            username="owner_admin",
            email="owner@edusphere.test",
            password=self.owner_password,
            first_name="Platform",
            last_name="Owner",
            role=User.Role.PLATFORM_OWNER,
            is_staff=True,
            is_superuser=True,
        )

    def _register_institute_payload(self, code="HIT-01", reg_no="REG-001", email="info@hit.edu",
                                    dir_email="dg@hit.edu", dir_username="dg_hit"):
        doc = SimpleUploadedFile("affiliation.pdf", b"%PDF-1.4 test content", content_type="application/pdf")
        return {
            "institute_name": f"Institute {code}",
            "institute_type": Institute.InstituteType.ENGINEERING,
            "institute_code": code,
            "university_affiliation": "State Technical University",
            "registration_number": reg_no,
            "official_email": email,
            "contact_number": "+91 9876500001",
            "city": "Pune",
            "state": "Maharashtra",
            "address": "123 Knowledge Park",
            "supporting_document": doc,
            "director_full_name": "Dr. Arjun Verma",
            "director_username": dir_username,
            "director_email": dir_email,
            "password": "DirectorStrong!Pass2026",
            "confirm_password": "DirectorStrong!Pass2026",
        }

    def test_public_pages_return_200(self):
        for name in ["dashboards:landing", "dashboards:about", "dashboards:contact",
                     "dashboards:privacy", "dashboards:terms", "accounts:login",
                     "accounts:register_institute"]:
            resp = self.client.get(reverse(name))
            self.assertEqual(resp.status_code, 200, f"Failed for {name}")

    def test_registration_creates_pending_and_blocks_login_until_approved(self):
        payload = self._register_institute_payload()
        resp = self.client.post(reverse("accounts:register_institute"), payload)
        self.assertRedirects(resp, reverse("accounts:registration_success"))

        inst = Institute.objects.get(code="HIT-01")
        self.assertEqual(inst.status, Institute.Status.PENDING)
        self.assertTrue(InstituteRegistrationRequest.objects.filter(institute=inst, decision="pending").exists())
        self.assertTrue(InstituteSubscription.objects.filter(institute=inst).exists())
        self.assertTrue(Notification.objects.filter(recipient=self.owner, institute=inst).exists())
        self.assertTrue(AuditLog.objects.filter(action=AuditLog.Action.REGISTER, institute=inst).exists())

        # Pending director must NOT be allowed to log in
        login_resp = self.client.post(
            reverse("accounts:login"),
            {"identifier": "dg_hit", "password": "DirectorStrong!Pass2026"},
        )
        self.assertEqual(login_resp.status_code, 403)
        self.assertNotIn("_auth_user_id", self.client.session)

        # Platform Owner approves the institute
        owner_client = Client()
        owner_client.force_login(self.owner)
        req = inst.registration_request
        approve_resp = owner_client.post(
            reverse("institutes:owner_approve_request", args=[req.pk]),
            {"notes": "Verified affiliation document."},
        )
        self.assertEqual(approve_resp.status_code, 302)
        inst.refresh_from_db()
        self.assertEqual(inst.status, Institute.Status.ACTIVE)

        # Now Director General can log in and reach dashboard
        dg_login = self.client.post(
            reverse("accounts:login"),
            {"identifier": "dg@hit.edu", "password": "DirectorStrong!Pass2026"},
        )
        self.assertRedirects(dg_login, reverse("dashboards:redirect"), target_status_code=302)
        dash = self.client.get(reverse("dashboards:super_admin"))
        self.assertEqual(dash.status_code, 200)
        self.assertContains(dash, inst.name)

    def test_rejection_workflow_blocks_access(self):
        self.client.post(reverse("accounts:register_institute"), self._register_institute_payload(
            code="REJ-01", reg_no="REG-REJ", email="info@rej.edu", dir_email="dg@rej.edu", dir_username="dg_rej"
        ))
        inst = Institute.objects.get(code="REJ-01")
        owner_client = Client()
        owner_client.force_login(self.owner)
        owner_client.post(
            reverse("institutes:owner_reject_request", args=[inst.registration_request.pk]),
            {"reason": "Incomplete affiliation document."},
        )
        inst.refresh_from_db()
        self.assertEqual(inst.status, Institute.Status.REJECTED)
        login_resp = self.client.post(
            reverse("accounts:login"),
            {"identifier": "dg_rej", "password": "DirectorStrong!Pass2026"},
        )
        self.assertEqual(login_resp.status_code, 403)

    def test_suspended_institute_immediately_loses_existing_session(self):
        self.client.post(reverse("accounts:register_institute"), self._register_institute_payload(
            code="SUS-01", reg_no="REG-SUS", email="info@sus.edu", dir_email="dg@sus.edu", dir_username="dg_sus"
        ))
        inst = Institute.objects.get(code="SUS-01")
        inst.status = Institute.Status.ACTIVE
        inst.save()

        dg_client = Client()
        dg_client.force_login(inst.director)
        self.assertEqual(dg_client.get(reverse("dashboards:super_admin")).status_code, 200)

        # Platform Owner suspends institute while director session is active
        owner_client = Client()
        owner_client.force_login(self.owner)
        owner_client.post(
            reverse("institutes:owner_suspend_institute", args=[inst.pk]),
            {"reason": "Subscription overdue."},
        )

        # Next request from existing session MUST be terminated & redirected
        resp = dg_client.get(reverse("dashboards:super_admin"))
        self.assertEqual(resp.status_code, 302)
        self.assertIn(reverse("accounts:access_blocked"), resp["Location"])
        self.assertNotIn("_auth_user_id", dg_client.session)

    def test_rbac_and_tenant_data_isolation(self):
        # Create two active institutes A and B
        inst_a = Institute.objects.create(
            name="College Alpha", code="ALP", institute_type="engineering",
            university_affiliation="Univ A", registration_number="REG-A",
            official_email="a@college.test", contact_number="111", address="Addr A",
            status=Institute.Status.ACTIVE,
        )
        inst_b = Institute.objects.create(
            name="College Beta", code="BET", institute_type="degree",
            university_affiliation="Univ B", registration_number="REG-B",
            official_email="b@college.test", contact_number="222", address="Addr B",
            status=Institute.Status.ACTIVE,
        )
        dg_a = User.objects.create_user(
            username="dg_alpha", email="dg@alpha.test", password="Password!1234",
            role=User.Role.SUPER_ADMIN, institute=inst_a,
        )
        Department.objects.create(institute=inst_a, name="Alpha CS", code="CS")
        Department.objects.create(institute=inst_b, name="Beta Secret Dept", code="SEC")

        client_a = Client()
        client_a.force_login(dg_a)

        # Director General MUST NOT access Platform Owner views
        self.assertEqual(client_a.get(reverse("dashboards:owner")).status_code, 403)
        self.assertEqual(client_a.get(reverse("institutes:owner_all_institutes")).status_code, 403)
        self.assertEqual(client_a.get(reverse("audit_logs:owner_logs")).status_code, 403)

        # Director General of A sees Alpha CS, NEVER Beta Secret Dept
        dept_resp = client_a.get(reverse("dashboards:institute_departments"))
        self.assertEqual(dept_resp.status_code, 200)
        self.assertContains(dept_resp, "Alpha CS")
        self.assertNotContains(dept_resp, "Beta Secret Dept")

        # Director General of A CANNOT download B's document
        doc_resp = client_a.get(reverse("institutes:download_document", args=[inst_b.pk]))
        self.assertEqual(doc_resp.status_code, 403)

    def test_login_rate_limiting(self):
        for _ in range(5):
            resp = self.client.post(
                reverse("accounts:login"),
                {"identifier": "nonexistent_user", "password": "wrong"},
            )
            self.assertEqual(resp.status_code, 401)
        blocked = self.client.post(
            reverse("accounts:login"),
            {"identifier": "nonexistent_user", "password": "wrong"},
        )
        self.assertEqual(blocked.status_code, 429)

    def test_owner_pages_render_200(self):
        owner_client = Client()
        owner_client.force_login(self.owner)
        for name in [
            "dashboards:owner",
            "institutes:owner_requests_list",
            "institutes:owner_all_institutes",
            "institutes:owner_active_institutes",
            "institutes:owner_suspended_institutes",
            "institutes:owner_subscriptions",
            "institutes:owner_settings",
            "reports:owner_reports",
            "audit_logs:owner_logs",
            "notifications:list",
            "accounts:profile",
        ]:
            resp = owner_client.get(reverse(name))
            self.assertEqual(resp.status_code, 200, f"Owner page failed: {name}")
