"""Role-based access control.

Roles are ordered: student < professor < admin < super_admin.
Two rules prevent privilege escalation:
1. You can only manage accounts whose role is strictly BELOW yours
   (super_admin is the exception: it may manage admins and other super admins).
2. You can only grant a role you are allowed to manage.
Plus: nobody can block, demote or delete themselves, and the last active super admin
can never be removed.
"""
from .models import ROLE_RANK, User

# v13: rank of the "linear" roles, used to derive their default permissions.
LINEAR_RANK = {"student": 0, "professor": 1, "admin": 2, "super_admin": 3}

PERMISSIONS = {
    # content
    "content.manage_own": "professor",     # create/edit/publish own lessons, documents, terms
    "content.manage_all": "admin",         # edit anybody's content, chapters structure
    # people
    "users.view": "admin",
    "users.manage": "admin",               # bounded by can_manage_role()
    "audit.view": "admin",
    # platform
    "ai.configure": "admin",
    "integrations.manage": "admin",
    "system.manage": "admin",              # v9.3: maintenance mode, system health, cleanup
    "system.backup": "super_admin",        # v9.3: full backups contain every account: super admins only        # v9.2: API keys & external services from the admin page
    "site.customize": "admin",             # site name, texts, colours, feature switches (v7)
    "usage.view": "admin",
    "security.view": "admin",              # security dashboard (v8)
    "security.manage": "admin",
    "notifications.broadcast": "admin",    # announcements to everyone / a role / a class (v8)            # resolve alerts, unlock accounts (bounded by can_manage_user)
    # teaching (v8): professors and above
    "teaching.dashboard": "professor",
    # v10.2
    "support.manage": "admin",             # answer support tickets, edit the FAQ
    # v13
    "content.publish": "professor",        # publish own verified content (revoke it: the teacher submits for approval)
    "reports.manage": "admin",             # error reports sent by users (wrong answer, broken PDF...)
    "analytics.view": "admin",             # analytics centre + CSV exports
    "philo.manage": "admin",               # philosophy methodologies, philosophers, concepts, rubrics
    "ai.generate": "professor",            # long lesson / exam / exercise generators
    "exams.design": "professor",           # A4 exam designer
}

# v13: the two non-linear roles get an explicit list (nothing implied by their rank).
ROLE_GRANTS = {
    "moderator": {"support.manage", "reports.manage", "notifications.broadcast", "users.view"},
    "content_editor": {"content.manage_own", "content.manage_all", "content.publish", "reports.manage",
                       "philo.manage", "ai.generate", "exams.design"},
}

# What an administrator may add to / remove from ONE account on top of its role. Platform-wide
# powers (users, security, system, backups, integrations, AI keys) stay attached to roles.
GRANTABLE = {"content.manage_own", "content.manage_all", "content.publish", "reports.manage", "analytics.view",
             "philo.manage", "ai.generate", "exams.design", "support.manage", "notifications.broadcast",
             "teaching.dashboard", "users.view"}

PERMISSION_LABELS = {
    "users.manage": "Gérer les comptes (rôles, suspension, mots de passe)",
    "audit.view": "Consulter le journal d’audit",
    "ai.configure": "Configurer l’IA (fonctions, quotas, prompts)",
    "integrations.manage": "Gérer les intégrations et clés API",
    "system.manage": "Administrer le système",
    "system.backup": "Sauvegardes et restauration",
    "site.customize": "Personnaliser le site (logo, accueil, pied de page)",
    "usage.view": "Consulter l’usage de l’IA",
    "security.view": "Consulter la sécurité",
    "security.manage": "Gérer la sécurité",
    "content.manage_own": "Créer et modifier son propre contenu",
    "content.manage_all": "Modifier tout le contenu (structure, autres auteurs)",
    "content.publish": "Publier sans validation",
    "reports.manage": "Traiter les signalements",
    "analytics.view": "Voir les analyses et exporter en CSV",
    "philo.manage": "Gérer la philosophie (méthodologies, philosophes, barèmes)",
    "ai.generate": "Utiliser les générateurs IA (leçons longues, examens)",
    "exams.design": "Concevoir des examens A4",
    "support.manage": "Répondre au support",
    "notifications.broadcast": "Envoyer des annonces",
    "teaching.dashboard": "Tableau de bord enseignant",
    "users.view": "Voir la liste des comptes",
}


def role_permissions(role: str) -> set[str]:
    if role in ROLE_GRANTS:
        return set(ROLE_GRANTS[role])
    rank = LINEAR_RANK.get(role, 0)
    return {p for p, need in PERMISSIONS.items() if rank >= LINEAR_RANK[need]}


def effective_permissions(user: User | None) -> set[str]:
    if user is None or not user.is_active:
        return set()
    perms = role_permissions(user.role)
    if user.role == "super_admin":
        return perms              # never reduced: the platform must always keep a full administrator
    ov = user.overrides()
    perms |= set(ov["grant"]) & GRANTABLE
    perms -= set(ov["revoke"]) & GRANTABLE
    return perms


def has_permission(user: User | None, perm: str) -> bool:
    if perm not in PERMISSIONS:
        raise KeyError(perm)
    return perm in effective_permissions(user)


def permissions_for(user: User | None) -> list[str]:
    return sorted(effective_permissions(user))


def can_manage_role(actor: User, role: str) -> bool:
    if role not in ROLE_RANK or not has_permission(actor, "users.manage"):
        return False
    if actor.role == "super_admin":
        return True
    return ROLE_RANK[role] < actor.rank


def manageable_roles(actor: User) -> list[str]:
    return [r for r in ROLE_RANK if can_manage_role(actor, r)]


def can_manage_user(actor: User, target: User) -> bool:
    return actor.id != target.id and can_manage_role(actor, target.role)


def can_edit_content(user: User, obj) -> bool:
    """Admins edit everything. Professors edit what they created AND the built-in AI library
    (origin "ai_draft"): reviewing, correcting and verifying it is precisely their job."""
    if has_permission(user, "content.manage_all"):
        return True
    if not has_permission(user, "content.manage_own"):
        return False
    if getattr(obj, "created_by_id", None) == user.id:
        return True
    if getattr(obj, "origin", "staff") != "ai_draft":
        return False
    # v11: a professor reviews the built-in library of the subjects they teach only.
    from .services.subjects import can_teach, subject_of
    return can_teach(user, subject_of(obj))


def can_delete_content(user: User, obj) -> bool:
    """Deleting library items is admin-only; professors can unpublish them instead."""
    if getattr(obj, "origin", "staff") == "ai_draft":
        return has_permission(user, "content.manage_all")
    return can_edit_content(user, obj)
