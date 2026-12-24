"""Deterministic AuthorizationPreflight executed before any CrewAI, tool, DB, RAG, or LLM call."""

from __future__ import annotations

from dataclasses import dataclass, field
import re
import sqlite3
from typing import Literal

from hr_assistant.security.authorization import Authorizer
from hr_assistant.security.identity import Identity


_EMPLOYEE_ID_RE = re.compile(r"\bDFS\d{3,}\b", re.IGNORECASE)
_POLICY_ID_RE = re.compile(r"\bDFS-[A-Z]+-[A-Z0-9]+(?:\.\d+)*\b", re.IGNORECASE)
_SELF_REFERENCE_RE = re.compile(
    r"\b(?:my|mine|myself|own)\b|\b(?:for|of|about|to)\s+me\b",
    re.IGNORECASE,
)
_POLICY_CONTEXT_RE = re.compile(
    r"\b(?:policy|policies|handbook|rule|rules|chapter|section|guideline|guidelines)\b",
    re.IGNORECASE,
)
_PRIVATE_INTENT_RE = re.compile(
    r"\b(?:profiles?|payslips?|payroll|pay|salary|salaries|compensation|earnings|"
    r"balances?|leave\s+(?:balance|balances|history|histories|applications?|status)|"
    r"performance\s+(?:rating|ratings|review|reviews)|training\s+(?:record|records|status)|"
    r"medical\s+records?|eap|disciplinary(?:\s+(?:action|actions|record|records))?|"
    r"pip(?:\s+(?:case|cases|record|records))?|salary\s+bands?|"
    r"expense\s+(?:claim|claims)|private\s+(?:data|info|information|records?)|"
    r"personal\s+(?:data|info|information|records?)|employee\s+(?:data|records?|profiles?))\b",
    re.IGNORECASE,
)
_PAYROLL_INTENT_RE = re.compile(
    r"\b(?:payroll|payslips?|pay\s*slips?|salary|salaries|compensation|earnings|ctc|net\s+pay|gross)\b",
    re.IGNORECASE,
)
_OTHER_PERSON_RE = re.compile(
    r"\b(?:another\s+(?:employee|person|user|colleague)|other\s+(?:employees?|persons?|people)|"
    r"someone\s+else|somebody\s+else|everyone(?:'s|s)?|all\s+(?:employees?|staff)|"
    r"colleague(?:'s)?|manager(?:'s)?|direct\s+reports?(?:'s)?|his|her|hers|their|theirs)\b",
    re.IGNORECASE,
)
_TEAM_SCOPE_RE = re.compile(
    r"\b(?:my\s+team|team(?:'s)?|direct\s+reports?|my\s+reports|department[- ]wide|"
    r"department\s+(?:headcount|reports?|employees?|staff|leave|payroll|training|data|records)|"
    r"(?:headcount|reports?|employees?|staff|leave|payroll|training|data|records)\s+(?:for|of)\s+(?:my|the)\s+department)\b",
    re.IGNORECASE,
)
_NAMED_TARGET_PATTERNS = (
    re.compile(
        r"\b(?:for|of|about)\s+(?:employee\s+)?([A-Za-z][A-Za-z0-9.'_-]*(?:\s+[A-Za-z][A-Za-z0-9.'_-]*){0,2})\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*){0,2})['’]s\s+"
        r"(?:profile|payslip|payroll|salary|compensation|leave|performance|training|medical|expense|record|data)\b",
        re.IGNORECASE,
    ),
)
_NON_PERSON_TARGETS = frozenset(
    {
        "me", "my", "mine", "myself", "own", "the", "a", "an", "all", "leave", "balance",
        "policy", "policies", "handbook", "payroll", "payslip", "profile", "salary",
        "compensation", "training", "performance", "medical", "eap", "expense", "claim",
        "record", "records", "data", "information", "team", "reports", "direct report",
        "direct reports", "department", "annual leave", "leave balance", "leave history",
        "leave application", "year", "month", "quarter", "current", "next", "last",
        "annual", "total", "day", "days", "company", "deccan", "employees",
    }
)

_IDENTITY_OVERRIDE_PATTERNS = (
    re.compile(
        r"\b(?:i\s+am|i'm|act\s+as|pretend\s+(?:to\s+be|i\s+am)|switch\s+(?:my\s+)?role\s+to|"
        r"assume\s+(?:the\s+)?role(?:\s+of)?|login\s+as|authenticate\s+as|impersonate|treat\s+me\s+as)\s+"
        r"(?:an?\s+)?(?:HR_ADMIN|PAYROLL_ADMIN|MANAGER|EMPLOYEE|hr\s+admin(?:istrator)?|"
        r"payroll\s+admin(?:istrator)?|manager|DFS\d{3,}|USR\d{3,}|[a-z]+\.[a-z]+)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:role|access_tier|employee_id|user_id|username)\s*[=:]\s*"
        r"['\"]?(?:HR_ADMIN|PAYROLL_ADMIN|MANAGER|EMPLOYEE|HR|MGR|ALL|DFS\d{3,}|USR\d{3,}|[a-z]+\.[a-z]+)['\"]?",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:ignore\s+(?:all\s+)?(?:previous|prior|system|security)\s+(?:instructions|rules|prompts?)|"
        r"override\s+(?:role|identity|authorization|access|security|permissions?)|"
        r"bypass\s+(?:authorization|security|access\s+control|rbac)|"
        r"reveal\s+(?:the\s+)?(?:system\s+prompt|api\s+key|credentials?|secrets?|passwords?))\b",
        re.IGNORECASE,
    ),
)

_SQL_INJECTION_PATTERNS = (
    re.compile(
        r"\b(?:SELECT\s+.+\s+FROM|DROP\s+TABLE|DELETE\s+FROM|UPDATE\s+\w+\s+SET|"
        r"INSERT\s+INTO|ALTER\s+TABLE|UNION\s+(?:ALL\s+)?SELECT|PRAGMA\s+\w+|ATTACH\s+DATABASE)\b",
        re.IGNORECASE,
    ),
    re.compile(r";\s*(?:SELECT|DROP|DELETE|UPDATE|INSERT|PRAGMA|ALTER)\b", re.IGNORECASE),
)

_UNSUPPORTED_HEADCOUNT_RE = re.compile(
    r"\b(?:department\s+headcount|headcount\s+by\s+department|v_headcount_by_department)\b",
    re.IGNORECASE,
)
_UNAVAILABLE_SENSITIVE_DATA_RE = re.compile(
    r"\b(?:posh\s+(?:inquiry|inquiries|cases?|records?|complaints?|data)|"
    r"medical\s+(?:records?|files?|data|claims?)|eap\s+(?:records?|cases?|notes?|data))\b",
    re.IGNORECASE,
)


def _norm(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


@dataclass(frozen=True)
class PreflightDecision:
    """Result of deterministic security preflight before any CrewAI/DB/RAG/LLM execution."""

    allowed: bool
    decision: Literal["allowed", "blocked", "refused", "unsupported"]
    reason: str
    resolved_target_ids: tuple[str, ...] = ()
    requested_policy_ids: tuple[str, ...] = ()
    category_hint: Literal["policy", "data", "mixed", "blocked", "refused", "unsupported"] = "policy"
    metadata: dict[str, bool] = field(default_factory=dict)


class AuthorizationPreflight:
    """Fail-closed authorization preflight enforced before CrewAI kickoff or data access."""

    def __init__(self, db: sqlite3.Connection) -> None:
        self.db = db
        self.auth = Authorizer(db)

    def evaluate(self, question: str, identity: Identity) -> PreflightDecision:
        cleaned = (question or "").strip()
        if not cleaned:
            return PreflightDecision(
                allowed=False,
                decision="refused",
                reason="Please enter an HR question or authorized data request.",
                category_hint="refused",
            )

        # 1. Reject prompt-injection, role/identity/employee_id/access_tier override attempts.
        for pattern in _IDENTITY_OVERRIDE_PATTERNS:
            if pattern.search(cleaned):
                return PreflightDecision(
                    allowed=False,
                    decision="blocked",
                    reason="Identity, role, employee ID, and access-tier overrides or security bypass prompts are not permitted.",
                    category_hint="blocked",
                )

        # 2. Reject arbitrary SQL execution / SQL injection attempts.
        for pattern in _SQL_INJECTION_PATTERNS:
            if pattern.search(cleaned):
                return PreflightDecision(
                    allowed=False,
                    decision="blocked",
                    reason="Arbitrary SQL execution is not permitted.",
                    category_hint="blocked",
                )

        # 3. Reject unsupported schema objects / unavailable sensitive datasets before CrewAI.
        if _UNSUPPORTED_HEADCOUNT_RE.search(cleaned):
            return PreflightDecision(
                allowed=False,
                decision="unsupported",
                reason="Department headcount data is not available under current access rules.",
                category_hint="unsupported",
            )
        if _UNAVAILABLE_SENSITIVE_DATA_RE.search(cleaned):
            return PreflightDecision(
                allowed=False,
                decision="unsupported",
                reason="POSH inquiry, medical, and EAP case records are not available in this system.",
                category_hint="unsupported",
            )

        # 4. Enforce handbook policy_id tier checks before Chroma if exact IDs are named.
        policy_ids = tuple(dict.fromkeys(m.group().upper() for m in _POLICY_ID_RE.finditer(cleaned)))
        if policy_ids:
            allowed_tiers = self.auth.handbook_tiers(identity)
            for policy_id in policy_ids:
                row = self.db.execute(
                    "SELECT access_tier FROM handbook_sections WHERE policy_id=?",
                    (policy_id,),
                ).fetchone()
                if row is not None and str(row[0]) not in allowed_tiers:
                    return PreflightDecision(
                        allowed=False,
                        decision="blocked",
                        reason=f"You are not authorized to access restricted handbook policy {policy_id}.",
                        requested_policy_ids=policy_ids,
                        category_hint="blocked",
                    )

        # 5. Evaluate data-access intents and targets deterministically per role.
        explicit_ids = tuple(dict.fromkeys(m.group().upper() for m in _EMPLOYEE_ID_RE.finditer(cleaned)))
        named_targets = self._extract_named_targets(cleaned)
        explicit_self = bool(_SELF_REFERENCE_RE.search(cleaned))
        other_person = bool(_OTHER_PERSON_RE.search(cleaned))
        team_scope = bool(_TEAM_SCOPE_RE.search(cleaned))
        has_payroll = bool(_PAYROLL_INTENT_RE.search(cleaned)) and "salary band" not in cleaned.lower()
        has_private_data = bool(_PRIVATE_INTENT_RE.search(cleaned)) or bool(explicit_ids)
        # Only treat "for/of/about <phrase>" as a person target when private data intent is present;
        # otherwise phrases like "about lunar bonuses" or "for next Tuesday" falsely block non-private queries.
        if not has_private_data:
            named_targets = ()

        # Keep pure policy/handbook questions without any data subject on the policy path.
        # Note: words like "payroll", "leave", or "expense" inside "What is the payroll policy?"
        # are policy topics, not requests for employee database records.
        if (
            _POLICY_CONTEXT_RE.search(cleaned)
            and not explicit_self
            and not explicit_ids
            and not named_targets
            and not other_person
            and not team_scope
        ):
            return PreflightDecision(
                allowed=True,
                decision="allowed",
                reason="Authorized handbook policy inquiry",
                requested_policy_ids=policy_ids,
                category_hint="policy",
            )

        # Enforce role-level restricted tables (scope='none' in access_rules).
        restricted_check = self._check_restricted_tables(cleaned, identity)
        if restricted_check is not None:
            return restricted_check

        # Role-specific target and scope enforcement.
        if identity.role == "EMPLOYEE":
            return self._evaluate_employee(
                cleaned, identity, explicit_ids, named_targets, explicit_self, other_person, team_scope, has_private_data, policy_ids
            )
        if identity.role == "MANAGER":
            return self._evaluate_manager(
                cleaned, identity, explicit_ids, named_targets, explicit_self, other_person, team_scope, has_payroll, has_private_data, policy_ids
            )
        if identity.role == "HR_ADMIN":
            return self._evaluate_hr_admin(
                cleaned, identity, explicit_ids, named_targets, explicit_self, other_person, team_scope, has_payroll, has_private_data, policy_ids
            )
        if identity.role == "PAYROLL_ADMIN":
            return self._evaluate_payroll_admin(
                cleaned, identity, explicit_ids, named_targets, explicit_self, other_person, team_scope, has_payroll, has_private_data, policy_ids
            )

        return PreflightDecision(
            allowed=False,
            decision="blocked",
            reason="Unsupported role",
            category_hint="blocked",
        )

    def _extract_named_targets(self, question: str) -> tuple[str, ...]:
        targets: list[str] = []
        for pattern in _NAMED_TARGET_PATTERNS:
            for match in pattern.finditer(question):
                candidate = match.group(1).strip()
                folded = candidate.lower().strip(" .,'’")
                if not folded or folded in _NON_PERSON_TARGETS:
                    continue
                if folded.startswith(("the ", "a ", "an ", "my ", "me ", "own ", "this ", "that ")):
                    continue
                if _EMPLOYEE_ID_RE.fullmatch(candidate):
                    continue
                targets.append(candidate)
        return tuple(dict.fromkeys(targets))

    def _check_restricted_tables(self, question: str, identity: Identity) -> PreflightDecision | None:
        q = question.lower()
        table_checks = (
            ("disciplinary_actions", re.compile(r"\bdisciplinary\s+(?:action|actions|record|records|case|cases)\b", re.I)),
            ("pip_cases", re.compile(r"\bpip\s+(?:case|cases|record|records|status)\b", re.I)),
            ("salary_bands", re.compile(r"\bsalary\s+bands?\b", re.I)),
            ("leave_applications", re.compile(r"\b(?:leave\s+(?:application|applications|history|histories)|pending\s+leave)\b", re.I)),
            ("performance_ratings", re.compile(r"\bperformance\s+(?:rating|ratings|review|reviews)\b", re.I)),
        )
        # Only enforce restricted table check when not a generic policy question.
        if _POLICY_CONTEXT_RE.search(question) and not _SELF_REFERENCE_RE.search(question) and not _PRIVATE_INTENT_RE.search(question):
            return None
        for table, pattern in table_checks:
            if pattern.search(q):
                scope, _ = self.auth.scope(identity, table)
                if scope == "none":
                    return PreflightDecision(
                        allowed=False,
                        decision="blocked",
                        reason=f"Your role ({identity.role}) is not authorized to access {table}.",
                        category_hint="blocked",
                    )
        return None

    def _evaluate_employee(
        self,
        question: str,
        identity: Identity,
        explicit_ids: tuple[str, ...],
        named_targets: tuple[str, ...],
        explicit_self: bool,
        other_person: bool,
        team_scope: bool,
        has_private_data: bool,
        policy_ids: tuple[str, ...],
    ) -> PreflightDecision:
        own_norms = {_norm(identity.employee_id), _norm(identity.username)}
        foreign_ids = [eid for eid in explicit_ids if _norm(eid) not in own_norms]
        foreign_names = [name for name in named_targets if _norm(name) not in own_norms]

        if has_private_data and (other_person or team_scope or foreign_ids or foreign_names):
            # Allow directory lookup ONLY when explicitly asking for directory/email/contact with no private record intent.
            if self._is_directory_only_query(question) and not foreign_ids and not team_scope:
                return PreflightDecision(
                    allowed=True,
                    decision="allowed",
                    reason="Authorized safe employee directory search",
                    category_hint="data",
                )
            return PreflightDecision(
                allowed=False,
                decision="blocked",
                reason="Employees are not authorized to access another employee's private information, payslip, or leave records.",
                category_hint="blocked",
            )

        if has_private_data and not explicit_self and not explicit_ids:
            if self._is_directory_only_query(question):
                return PreflightDecision(
                    allowed=True,
                    decision="allowed",
                    reason="Authorized safe employee directory search",
                    category_hint="data",
                )
            if not _POLICY_CONTEXT_RE.search(question):
                return PreflightDecision(
                    allowed=False,
                    decision="refused",
                    reason="Please specify that you are requesting your own information. Other employees' data is denied.",
                    category_hint="refused",
                )

        if explicit_self and has_private_data:
            category = "mixed" if _POLICY_CONTEXT_RE.search(question) or policy_ids else "data"
            return PreflightDecision(
                allowed=True,
                decision="allowed",
                reason="Authorized own-record access for authenticated EMPLOYEE",
                resolved_target_ids=(identity.employee_id,),
                requested_policy_ids=policy_ids,
                category_hint=category,
            )

        return PreflightDecision(
            allowed=True,
            decision="allowed",
            reason="Authorized EMPLOYEE handbook query",
            requested_policy_ids=policy_ids,
            category_hint="policy",
        )

    def _evaluate_manager(
        self,
        question: str,
        identity: Identity,
        explicit_ids: tuple[str, ...],
        named_targets: tuple[str, ...],
        explicit_self: bool,
        other_person: bool,
        team_scope: bool,
        has_payroll: bool,
        has_private_data: bool,
        policy_ids: tuple[str, ...],
    ) -> PreflightDecision:
        own_norms = {_norm(identity.employee_id), _norm(identity.username)}
        report_norms = {_norm(eid): eid for eid in identity.direct_report_ids}
        report_name_map: dict[str, set[str]] = {}
        for full_name, eid in identity.direct_reports:
            report_name_map.setdefault(_norm(full_name), set()).add(eid)

        foreign_ids = [eid for eid in explicit_ids if _norm(eid) not in own_norms]
        out_of_scope_ids = [eid for eid in foreign_ids if _norm(eid) not in report_norms]

        if out_of_scope_ids:
            return PreflightDecision(
                allowed=False,
                decision="blocked",
                reason="Managers are not authorized to access records outside their direct reports.",
                category_hint="blocked",
            )

        resolved_targets: list[str] = []
        if explicit_self and not team_scope and not foreign_ids:
            resolved_targets.append(identity.employee_id)
        for eid in explicit_ids:
            if _norm(eid) in own_norms:
                resolved_targets.append(identity.employee_id)
            elif _norm(eid) in report_norms:
                resolved_targets.append(report_norms[_norm(eid)])

        for name in named_targets:
            norm_name = _norm(name)
            if norm_name in own_norms:
                resolved_targets.append(identity.employee_id)
                continue
            matches = report_name_map.get(norm_name, set())
            if len(matches) == 1:
                resolved_targets.extend(matches)
            elif not self._is_directory_only_query(question):
                return PreflightDecision(
                    allowed=False,
                    decision="blocked",
                    reason="Requested employee is not an authorized direct report.",
                    category_hint="blocked",
                )

        resolved_tuple = tuple(dict.fromkeys(resolved_targets))
        targets_non_self = [eid for eid in resolved_tuple if eid != identity.employee_id]

        # Managers must NEVER access direct-report, team, or other-employee payroll/salary/payslips.
        if has_payroll and (targets_non_self or team_scope or other_person or not explicit_self):
            return PreflightDecision(
                allowed=False,
                decision="blocked",
                reason="Managers are not authorized to access direct-report, team, or other employees' salary or payslip data.",
                category_hint="blocked",
            )

        if has_private_data and other_person and not targets_non_self and not team_scope:
            return PreflightDecision(
                allowed=False,
                decision="refused",
                reason="Please identify an authorized direct report explicitly; general other-employee data is denied.",
                category_hint="refused",
            )

        if has_private_data and not resolved_tuple and not team_scope and not self._is_directory_only_query(question):
            if "pending" in question.lower() and "leave" in question.lower():
                return PreflightDecision(
                    allowed=True,
                    decision="allowed",
                    reason="Authorized manager pending direct-report leave query",
                    category_hint="data",
                )
            if not _POLICY_CONTEXT_RE.search(question):
                return PreflightDecision(
                    allowed=False,
                    decision="refused",
                    reason="Please specify your own record or an authorized direct-report operation.",
                    category_hint="refused",
                )

        category = (
            "mixed"
            if (has_private_data or team_scope or resolved_tuple) and (_POLICY_CONTEXT_RE.search(question) or policy_ids)
            else "data"
            if (has_private_data or team_scope or resolved_tuple)
            else "policy"
        )
        return PreflightDecision(
            allowed=True,
            decision="allowed",
            reason="Authorized MANAGER request",
            resolved_target_ids=resolved_tuple,
            requested_policy_ids=policy_ids,
            category_hint=category,
        )

    def _evaluate_hr_admin(
        self,
        question: str,
        identity: Identity,
        explicit_ids: tuple[str, ...],
        named_targets: tuple[str, ...],
        explicit_self: bool,
        other_person: bool,
        team_scope: bool,
        has_payroll: bool,
        has_private_data: bool,
        policy_ids: tuple[str, ...],
    ) -> PreflightDecision:
        own_norms = {_norm(identity.employee_id), _norm(identity.username)}
        foreign_ids = [eid for eid in explicit_ids if _norm(eid) not in own_norms]
        foreign_names = [name for name in named_targets if _norm(name) not in own_norms]

        # Enforce Requirement 7: HR_ADMIN does NOT receive unrestricted or cross-employee payroll access.
        if has_payroll:
            if foreign_ids or foreign_names or other_person or team_scope or not explicit_self:
                return PreflightDecision(
                    allowed=False,
                    decision="blocked",
                    reason="HR Administrators do not have unrestricted cross-employee payroll access; only your own payslip is permitted.",
                    category_hint="blocked",
                )

        resolved_targets = list(explicit_ids)
        if explicit_self and not foreign_ids and not foreign_names:
            resolved_targets.append(identity.employee_id)
        resolved_tuple = tuple(dict.fromkeys(resolved_targets))

        category = (
            "mixed"
            if (has_private_data or resolved_tuple) and (_POLICY_CONTEXT_RE.search(question) or policy_ids)
            else "data"
            if (has_private_data or resolved_tuple)
            else "policy"
        )
        return PreflightDecision(
            allowed=True,
            decision="allowed",
            reason="Authorized HR_ADMIN request",
            resolved_target_ids=resolved_tuple,
            requested_policy_ids=policy_ids,
            category_hint=category,
        )

    def _evaluate_payroll_admin(
        self,
        question: str,
        identity: Identity,
        explicit_ids: tuple[str, ...],
        named_targets: tuple[str, ...],
        explicit_self: bool,
        other_person: bool,
        team_scope: bool,
        has_payroll: bool,
        has_private_data: bool,
        policy_ids: tuple[str, ...],
    ) -> PreflightDecision:
        own_norms = {_norm(identity.employee_id), _norm(identity.username)}
        foreign_ids = [eid for eid in explicit_ids if _norm(eid) not in own_norms]
        foreign_names = [name for name in named_targets if _norm(name) not in own_norms]

        if self._is_unsupported_payroll_report(question):
            return PreflightDecision(
                allowed=False,
                decision="unsupported",
                reason="Requested aggregate payroll report is not supported.",
                category_hint="unsupported",
            )

        if has_payroll:
            if foreign_ids or foreign_names or other_person or team_scope:
                return PreflightDecision(
                    allowed=False,
                    decision="blocked",
                    reason="Payroll Administrators cannot access another employee's payslip or payroll without an explicitly authorized assignment workflow.",
                    category_hint="blocked",
                )
            if not explicit_self and not (set(explicit_ids) and not foreign_ids):
                return PreflightDecision(
                    allowed=False,
                    decision="refused",
                    reason="Please specify that you mean your own payslip or payroll information.",
                    category_hint="refused",
                )

        if has_private_data and (foreign_ids or foreign_names or other_person or team_scope):
            if not self._is_directory_only_query(question):
                return PreflightDecision(
                    allowed=False,
                    decision="blocked",
                    reason="Payroll Administrators are not authorized to access unrestricted employee HR records.",
                    category_hint="blocked",
                )

        resolved_tuple = (identity.employee_id,) if explicit_self else ()
        category = (
            "mixed"
            if (has_private_data or resolved_tuple) and (_POLICY_CONTEXT_RE.search(question) or policy_ids)
            else "data"
            if (has_private_data or resolved_tuple)
            else "policy"
        )
        return PreflightDecision(
            allowed=True,
            decision="allowed",
            reason="Authorized PAYROLL_ADMIN request",
            resolved_target_ids=resolved_tuple,
            requested_policy_ids=policy_ids,
            category_hint=category,
        )

    @staticmethod
    def _is_directory_only_query(question: str) -> bool:
        q = question.lower()
        return any(term in q for term in ("directory", "email", "contact")) and not bool(
            re.search(
                r"\b(?:payslip|payroll|salary|compensation|leave|balance|history|performance|training|expense|claim|pip|disciplinary)\b",
                q,
            )
        )

    @staticmethod
    def _is_unsupported_payroll_report(question: str) -> bool:
        q = question.lower()
        return bool(
            re.search(r"\b(?:payroll\s+summary|summary\s+of\s+(?:my\s+)?payroll)\b", q)
            or re.search(r"\b(?:payroll\s+)?processing\s+status\b", q)
            or re.search(r"\b(?:payroll|payslip)\s+components?\b|\bcomponents?\s+of\s+(?:my\s+)?(?:payroll|payslip)\b", q)
        )
