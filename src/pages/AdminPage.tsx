import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Database,
  ExternalLink,
  FileText,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Mail,
  Pencil,
  Plus,
  Search,
  Settings,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SeoHead } from '../components/SeoHead';
import { ConfirmDialog } from '../components/admin/ConfirmDialog';
import { PostEditorForm } from '../components/admin/PostEditorForm';
import { SettingsManager } from '../components/admin/SettingsManager';
import { MessagesInbox, StaffManager } from '../components/admin/StaffAndMessages';
import { TaxonomyManager } from '../components/admin/TaxonomyManager';
import { useAuth } from '../context/AuthContext';
import { useSiteData } from '../context/SiteDataContext';
import {
  deleteCategoryFromDb,
  deleteContactMessage,
  deletePostFromDb,
  deleteStaffUserFromDb,
  deleteTagFromDb,
  fetchActivityLogs,
  fetchAllPostsForStaff,
  fetchAllStaffUsers,
  fetchCategories,
  fetchContactMessages,
  fetchSiteSettings,
  fetchTags,
  saveCategoryToDb,
  savePostToDb,
  saveSiteSettingsToDb,
  saveStaffUserToDb,
  saveTagToDb,
  seedInitialContentToDb,
  updateContactMessageStatus,
} from '../services/cms';
import type {
  ActivityLog,
  Category,
  ContactMessage,
  MessageStatus,
  Post,
  PostStatus,
  SiteSettings,
  StaffRole,
  StaffUser,
  Tag,
} from '../types';
import { formatDisplayDate, formatNumber } from '../utils/sanitize';

type AdminTab = 'overview' | 'posts' | 'taxonomy' | 'settings' | 'users' | 'messages';

interface PendingDelete {
  kind: 'post' | 'category' | 'tag' | 'staff' | 'message';
  id: string;
  label: string;
}

export const AdminPage: React.FC = () => {
  const { user, authReady, role, isAdmin, isEditor, authError, signInWithGoogle, signOutUser } =
    useAuth();
  const { settings: publicSettings, refreshPublicData } = useSiteData();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [editingPost, setEditingPost] = useState<Post | null | 'new'>(null);

  const [posts, setPosts] = useState<Post[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(publicSettings);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const notify = (kind: 'success' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  const loadAdminWorkspace = useCallback(async () => {
    if (!user || !isEditor) return;
    setLoadingData(true);
    try {
      const [dbPosts, dbCats, dbTags, dbSettings, dbActivity] = await Promise.all([
        fetchAllPostsForStaff(100),
        fetchCategories(),
        fetchTags(),
        fetchSiteSettings(),
        fetchActivityLogs(),
      ]);
      setPosts(dbPosts);
      setCategories(dbCats);
      setTags(dbTags);
      if (dbSettings) setSiteSettings(dbSettings);
      setActivity(dbActivity);

      if (isAdmin) {
        const [dbStaff, dbMsgs] = await Promise.all([
          fetchAllStaffUsers(),
          fetchContactMessages(),
        ]);
        setStaff(dbStaff);
        setMessages(dbMsgs);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load dashboard records.');
    } finally {
      setLoadingData(false);
    }
  }, [user, isEditor, isAdmin]);

  useEffect(() => {
    if (authReady && user && isEditor) {
      void loadAdminWorkspace();
    }
  }, [authReady, user, isEditor, loadAdminWorkspace]);

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && p.categorySlug !== categoryFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hit =
          p.title.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [posts, statusFilter, categoryFilter, searchTerm]);

  const counts = useMemo(() => {
    return {
      total: posts.length,
      published: posts.filter((p) => p.status === 'published').length,
      draft: posts.filter((p) => p.status === 'draft').length,
      scheduled: posts.filter((p) => p.status === 'scheduled').length,
      featured: posts.filter((p) => p.isFeatured).length,
      unreadMessages: messages.filter((m) => m.status === 'new').length,
    };
  }, [posts, messages]);

  const handleSeedDatabase = async () => {
    if (!user || !isAdmin) return;
    setSeeding(true);
    try {
      await seedInitialContentToDb(user.uid, user.displayName || user.email || 'Admin');
      await Promise.all([loadAdminWorkspace(), refreshPublicData()]);
      notify('success', 'Imported 5 categories, 10 tags, site settings, and 10 sample posts.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not import sample data.');
    } finally {
      setSeeding(false);
    }
  };

  const handleSavePost = async (
    postPayload: Omit<Post, 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ) => {
    if (!user) return;
    await savePostToDb(
      postPayload,
      isNew,
      user.uid,
      user.displayName || user.email || 'Editor',
      isAdmin
    );
    setEditingPost(null);
    await Promise.all([loadAdminWorkspace(), refreshPublicData()]);
    notify('success', isNew ? 'Post created successfully.' : 'Post updated successfully.');
  };

  const handleQuickPostToggle = async (
    post: Post,
    patch: { status?: PostStatus; isFeatured?: boolean; showInRecent?: boolean }
  ) => {
    if (!user) return;
    try {
      await savePostToDb(
        {
          ...post,
          status: patch.status ?? post.status,
          isFeatured: patch.isFeatured ?? post.isFeatured,
          showInRecent: patch.showInRecent ?? post.showInRecent,
        },
        false,
        user.uid,
        user.displayName || user.email || 'Editor',
        isAdmin
      );
      await Promise.all([loadAdminWorkspace(), refreshPublicData()]);
      notify('success', 'Post updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update post.');
    }
  };

  const executePendingDelete = async () => {
    if (!pendingDelete || !user) return;
    setDeleteBusy(true);
    const actorName = user.displayName || user.email || 'Admin';
    try {
      if (pendingDelete.kind === 'post') {
        await deletePostFromDb(pendingDelete.id, pendingDelete.label, user.uid, actorName);
      } else if (pendingDelete.kind === 'category') {
        await deleteCategoryFromDb(pendingDelete.id, pendingDelete.label, user.uid, actorName);
      } else if (pendingDelete.kind === 'tag') {
        await deleteTagFromDb(pendingDelete.id, pendingDelete.label, user.uid, actorName);
      } else if (pendingDelete.kind === 'staff') {
        await deleteStaffUserFromDb(pendingDelete.id, pendingDelete.label, user.uid, actorName);
      } else if (pendingDelete.kind === 'message') {
        await deleteContactMessage(pendingDelete.id);
      }
      setPendingDelete(null);
      await Promise.all([loadAdminWorkspace(), refreshPublicData()]);
      notify('success', `Deleted "${pendingDelete.label}".`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleteBusy(false);
    }
  };

  // Auth loading screen
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA]">
        <p className="text-sm text-[#555B66]">Checking access permissions...</p>
      </div>
    );
  }

  // Protected sign-in gate
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] px-4 py-12">
        <SeoHead title="Admin Sign In – Prem Editor" description="Authorized sign-in portal for Prem Editor administrators and editors." />
        <div className="w-full max-w-md bg-white border border-[#E4E5E9] rounded-lg p-8">
          <Link to="/" className="inline-flex">
            <BrandLogo siteName={publicSettings.siteName} />
          </Link>
          <h1 className="mt-6 font-display text-2xl font-bold tracking-tight text-[#111318]">
            Admin Dashboard Sign In
          </h1>
          <p className="mt-2 text-sm text-[#555B66] leading-relaxed">
            Sign in with an authorized Google account to manage posts, prompts, categories, templates, and site settings.
          </p>

          {authError && (
            <div role="alert" className="mt-4 p-3 text-xs text-[#7F1D1D] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="mt-6 w-full py-2.5 px-4 text-sm font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors cursor-pointer"
          >
            Continue with Google
          </button>

          <div className="mt-6 pt-5 border-t border-[#ECEEF2] flex items-center justify-between text-xs">
            <Link to="/" className="text-[#555B66] hover:text-[#111318]">
              ← Back to website
            </Link>
            <span className="text-[#6B7280]">Role-protected access</span>
          </div>
        </div>
      </div>
    );
  }

  // Signed in, but unauthorized account
  if (!isEditor) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] px-4 py-12">
        <SeoHead title="Access Restricted – Prem Editor" description="Authorized staff only." />
        <div className="w-full max-w-md bg-white border border-[#E4E5E9] rounded-lg p-8">
          <BrandLogo siteName={publicSettings.siteName} />
          <h1 className="mt-6 font-display text-2xl font-bold text-[#111318]">Access Restricted</h1>
          <p className="mt-2 text-sm text-[#555B66] leading-relaxed">
            You are signed in as <strong>{user.email}</strong>, which does not currently have an Admin or Editor role on Prem Editor.
          </p>
          <div className="mt-4 p-3 bg-[#F4F5F7] border border-[#E4E5E9] rounded-md text-xs">
            <p className="text-[#555B66]">Share this User ID with an administrator to request access:</p>
            <p className="mt-1 font-mono text-[#111318] break-all select-all">{user.uid}</p>
          </div>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] cursor-pointer"
            >
              Sign Out
            </button>
            <Link to="/" className="text-xs font-medium text-[#555B66] hover:text-[#111318]">
              Return to homepage
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'posts', label: 'Posts', icon: FileText },
    { id: 'taxonomy', label: 'Categories & Tags', icon: FolderKanban },
    { id: 'settings', label: 'Site Settings', icon: Settings, adminOnly: true },
    { id: 'users', label: 'Team & Roles', icon: Users, adminOnly: true },
    { id: 'messages', label: 'Messages', icon: Mail, adminOnly: true },
  ];

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex flex-col lg:flex-row">
      <SeoHead title="Admin Dashboard – Prem Editor" description="Manage Prem Editor articles, categories, tags, users, and site settings." />

      {/* Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E4E5E9] flex flex-col">
        <div className="h-16 px-5 border-b border-[#E4E5E9] flex items-center justify-between gap-3">
          <Link to="/" className="inline-flex">
            <BrandLogo siteName={siteSettings.siteName} compact />
          </Link>
          <span className="font-mono text-[11px] font-medium text-[#1D4ED8] capitalize">
            {role}
          </span>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible" aria-label="Admin sections">
          {navItems
            .filter((n) => !n.adminOnly || isAdmin)
            .map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id && editingPost === null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setEditingPost(null);
                  }}
                  className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#111318] text-white'
                      : 'text-[#434955] hover:bg-[#F2F3F5] hover:text-[#111318]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'messages' && counts.unreadMessages > 0 && (
                    <span className="ml-auto font-mono text-[11px] tabular-nums opacity-80">
                      {counts.unreadMessages}
                    </span>
                  )}
                </button>
              );
            })}
        </nav>

        <div className="mt-auto hidden lg:block p-4 border-t border-[#E4E5E9] space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-[#111318] truncate">{user.displayName || 'Staff User'}</p>
            <p className="text-[#6B7280] truncate">{user.email}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D4D7DE] rounded-md text-[#111318] hover:bg-[#F2F3F5]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              View Site
            </Link>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D4D7DE] rounded-md text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-8 bg-white border-b border-[#E4E5E9] flex items-center justify-between gap-4">
          <div className="text-sm font-medium text-[#555B66] truncate">
            Prem Editor <span className="mx-1.5 text-[#D0D4DC]">/</span>{' '}
            <span className="text-[#111318] font-semibold capitalize">
              {editingPost !== null ? (editingPost === 'new' ? 'New Post' : 'Edit Post') : activeTab}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('posts');
                setEditingPost('new');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Post
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="lg:hidden inline-flex items-center justify-center p-2 text-[#B91C1C] border border-[#E4E5E9] rounded-md cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-8 flex-1">
          {toast && (
            <div
              role="status"
              className={`mb-6 px-4 py-3 text-sm rounded-md border flex items-center gap-2.5 ${
                toast.kind === 'success'
                  ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#14532D]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#7F1D1D]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast.text}</span>
            </div>
          )}

          {/* Post Editor View */}
          {editingPost !== null ? (
            <PostEditorForm
              initialPost={editingPost === 'new' ? null : editingPost}
              categories={categories}
              tags={tags}
              isAdmin={isAdmin}
              defaultAuthorName={user.displayName || 'Prem Editor Team'}
              actorUid={user.uid}
              onSave={handleSavePost}
              onCancel={() => setEditingPost(null)}
            />
          ) : loadingData ? (
            <p className="text-sm text-[#555B66]">Loading workspace records...</p>
          ) : (
            <>
              {/* Overview */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {isAdmin && posts.length === 0 && (
                    <div className="bg-white border border-[#D4D7DE] rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <Database className="w-5 h-5 text-[#1D4ED8] mt-0.5 shrink-0" />
                        <div>
                          <h2 className="font-display text-base font-bold text-[#111318]">
                            Initialize Database With Sample Content
                          </h2>
                          <p className="text-xs text-[#555B66] mt-1">
                            Your Firestore database is empty. Import the 5 categories, 10 tags, site settings, and 10 sample Prem Editor posts so you can edit them directly.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={() => void handleSeedDatabase()}
                        className="px-4 py-2 text-xs font-medium bg-[#1D4ED8] text-white rounded-md hover:bg-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {seeding ? 'Importing...' : 'Import Sample Data'}
                      </button>
                    </div>
                  )}

                  {/* KPI Row */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { label: 'Total Posts', value: counts.total },
                      { label: 'Published', value: counts.published },
                      { label: 'Drafts', value: counts.draft },
                      { label: 'Categories', value: categories.length },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="bg-white border border-[#E4E5E9] rounded-lg p-5"
                      >
                        <p className="text-xs font-medium text-[#6B7280]">{stat.label}</p>
                        <p className="mt-2 font-display text-3xl font-bold text-[#111318] tabular-nums">
                          {formatNumber(stat.value)}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Recent Activity */}
                    <div className="lg:col-span-7 bg-white border border-[#E4E5E9] rounded-lg p-6">
                      <h2 className="font-display text-base font-bold text-[#111318]">
                        Recent Activity
                      </h2>
                      {activity.length === 0 ? (
                        <p className="mt-4 text-xs text-[#6B7280]">
                          Activity entries will appear here as you create, edit, and publish content.
                        </p>
                      ) : (
                        <ul className="mt-4 divide-y divide-[#ECEEF2]">
                          {activity.slice(0, 8).map((log) => (
                            <li key={log.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                              <div className="min-w-0">
                                <p className="text-[#111318] truncate">
                                  <span className="font-medium">{log.actorName}</span>{' '}
                                  <span className="text-[#555B66]">{log.action}</span>
                                </p>
                                <p className="text-xs text-[#6B7280] truncate">{log.entityTitle}</p>
                              </div>
                              <span className="font-mono text-[11px] text-[#6B7280] capitalize shrink-0">
                                {log.entityType}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Quick Status Breakdown */}
                    <div className="lg:col-span-5 bg-white border border-[#E4E5E9] rounded-lg p-6 space-y-4">
                      <h2 className="font-display text-base font-bold text-[#111318]">
                        Editorial Summary
                      </h2>
                      <dl className="divide-y divide-[#ECEEF2] text-sm">
                        <div className="py-2.5 flex justify-between">
                          <dt className="text-[#555B66]">Featured on Homepage</dt>
                          <dd className="font-mono font-medium tabular-nums">{counts.featured}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between">
                          <dt className="text-[#555B66]">Scheduled Posts</dt>
                          <dd className="font-mono font-medium tabular-nums">{counts.scheduled}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between">
                          <dt className="text-[#555B66]">Active Tags</dt>
                          <dd className="font-mono font-medium tabular-nums">{tags.length}</dd>
                        </div>
                        {isAdmin && (
                          <div className="py-2.5 flex justify-between">
                            <dt className="text-[#555B66]">Unread Contact Messages</dt>
                            <dd className="font-mono font-medium tabular-nums">{counts.unreadMessages}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  </div>
                </div>
              )}

              {/* Posts Manager */}
              {activeTab === 'posts' && (
                <div className="space-y-4">
                  {/* Filters */}
                  <div className="bg-white border border-[#E4E5E9] rounded-lg p-4 flex flex-col md:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Filter by title, slug, or category..."
                        className="w-full pl-9 pr-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
                      />
                    </div>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="px-3 py-2 text-xs border border-[#D4D7DE] rounded-md bg-white"
                    >
                      <option value="all">All Statuses</option>
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                      <option value="scheduled">Scheduled</option>
                      <option value="unpublished">Unpublished</option>
                    </select>
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="px-3 py-2 text-xs border border-[#D4D7DE] rounded-md bg-white"
                    >
                      <option value="all">All Categories</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Table */}
                  <div className="bg-white border border-[#E4E5E9] rounded-lg overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-[#F4F5F7] border-b border-[#E4E5E9] text-xs text-[#555B66]">
                          <tr>
                            <th className="py-3 px-4 font-medium">Title</th>
                            <th className="py-3 px-4 font-medium">Category</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium">Date</th>
                            {isAdmin && <th className="py-3 px-4 font-medium text-center">Featured</th>}
                            <th className="py-3 px-4 font-medium text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECEEF2]">
                          {filteredPosts.length === 0 ? (
                            <tr>
                              <td colSpan={isAdmin ? 6 : 5} className="py-10 px-4 text-center text-xs text-[#6B7280]">
                                No posts match your filters. Click &ldquo;New Post&rdquo; to create an article.
                              </td>
                            </tr>
                          ) : (
                            filteredPosts.map((post) => (
                              <tr key={post.id} className="hover:bg-[#FAFAFA]">
                                <td className="py-3 px-4 max-w-xs">
                                  <p className="font-medium text-[#111318] truncate">{post.title}</p>
                                  <p className="font-mono text-[11px] text-[#6B7280] truncate">
                                    /{post.slug}
                                  </p>
                                </td>
                                <td className="py-3 px-4 text-xs text-[#434955] whitespace-nowrap">
                                  {post.categoryName}
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <select
                                    value={post.status}
                                    aria-label={`Change status for ${post.title}`}
                                    onChange={(e) =>
                                      void handleQuickPostToggle(post, {
                                        status: e.target.value as PostStatus,
                                      })
                                    }
                                    className={`text-xs font-medium bg-transparent border border-[#D4D7DE] rounded px-2 py-1 ${
                                      post.status === 'published'
                                        ? 'text-[#15803D]'
                                        : post.status === 'scheduled'
                                          ? 'text-[#B45309]'
                                          : 'text-[#555B66]'
                                    }`}
                                  >
                                    <option value="draft">Draft</option>
                                    <option value="published">Published</option>
                                    <option value="scheduled">Scheduled</option>
                                    <option value="unpublished">Unpublished</option>
                                  </select>
                                </td>
                                <td className="py-3 px-4 text-xs text-[#6B7280] tabular-nums whitespace-nowrap">
                                  {formatDisplayDate(post.publishedAt)}
                                </td>
                                {isAdmin && (
                                  <td className="py-3 px-4 text-center">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleQuickPostToggle(post, {
                                          isFeatured: !post.isFeatured,
                                        })
                                      }
                                      aria-label={`Toggle featured for ${post.title}`}
                                      className={`p-1 cursor-pointer ${
                                        post.isFeatured ? 'text-[#B45309]' : 'text-[#C5CAD3] hover:text-[#6B7280]'
                                      }`}
                                    >
                                      <Star
                                        className="w-4 h-4"
                                        fill={post.isFeatured ? 'currentColor' : 'none'}
                                      />
                                    </button>
                                  </td>
                                )}
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  {post.status === 'published' && (
                                    <Link
                                      to={`/post/${post.slug}`}
                                      aria-label={`Preview ${post.title}`}
                                      className="inline-flex p-1.5 text-[#555B66] hover:text-[#1D4ED8]"
                                    >
                                      <ExternalLink className="w-4 h-4" />
                                    </Link>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setEditingPost(post)}
                                    aria-label={`Edit ${post.title}`}
                                    className="inline-flex p-1.5 text-[#555B66] hover:text-[#1D4ED8] cursor-pointer ml-1"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPendingDelete({
                                          kind: 'post',
                                          id: post.id,
                                          label: post.title,
                                        })
                                      }
                                      aria-label={`Delete ${post.title}`}
                                      className="inline-flex p-1.5 text-[#555B66] hover:text-[#B91C1C] cursor-pointer ml-1"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Taxonomy */}
              {activeTab === 'taxonomy' && (
                <TaxonomyManager
                  categories={categories}
                  tags={tags}
                  isAdmin={isAdmin}
                  onSaveCategory={async (cat, isNew) => {
                    try {
                      await saveCategoryToDb(
                        cat,
                        isNew,
                        user.uid,
                        user.displayName || user.email || 'Admin'
                      );
                      await Promise.all([loadAdminWorkspace(), refreshPublicData()]);
                      notify('success', isNew ? 'Category added.' : 'Category updated.');
                    } catch (err) {
                      notify('error', err instanceof Error ? err.message : 'Unable to save category.');
                    }
                  }}
                  onDeleteCategory={(cat) =>
                    setPendingDelete({ kind: 'category', id: cat.id, label: cat.name })
                  }
                  onSaveTag={async (tag, isNew) => {
                    try {
                      await saveTagToDb(
                        tag,
                        isNew,
                        user.uid,
                        user.displayName || user.email || 'Editor'
                      );
                      await Promise.all([loadAdminWorkspace(), refreshPublicData()]);
                      notify('success', 'Tag saved.');
                    } catch (err) {
                      notify('error', err instanceof Error ? err.message : 'Unable to save tag.');
                    }
                  }}
                  onDeleteTag={(tag) =>
                    setPendingDelete({ kind: 'tag', id: tag.id, label: tag.name })
                  }
                />
              )}

              {/* Site Settings */}
              {activeTab === 'settings' && isAdmin && (
                <SettingsManager
                  settings={siteSettings}
                  onSave={async (next) => {
                    try {
                      await saveSiteSettingsToDb(
                        next,
                        user.uid,
                        user.displayName || user.email || 'Admin'
                      );
                      await Promise.all([loadAdminWorkspace(), refreshPublicData()]);
                      notify('success', 'Site settings updated.');
                    } catch (err) {
                      notify('error', err instanceof Error ? err.message : 'Unable to save settings.');
                    }
                  }}
                />
              )}

              {/* Users & Roles */}
              {activeTab === 'users' && isAdmin && (
                <StaffManager
                  staff={staff}
                  currentUid={user.uid}
                  onSaveStaff={async (payload: { uid: string; email: string; displayName: string; role: StaffRole; active: boolean }, isNew: boolean) => {
                    try {
                      await saveStaffUserToDb(
                        payload,
                        isNew,
                        user.uid,
                        user.displayName || user.email || 'Admin'
                      );
                      await loadAdminWorkspace();
                      notify('success', isNew ? 'Team member added.' : 'Team role updated.');
                    } catch (err) {
                      notify('error', err instanceof Error ? err.message : 'Unable to update team member.');
                    }
                  }}
                  onDeleteStaff={(member) =>
                    setPendingDelete({ kind: 'staff', id: member.uid, label: member.email })
                  }
                />
              )}

              {/* Contact Messages */}
              {activeTab === 'messages' && isAdmin && (
                <MessagesInbox
                  messages={messages}
                  onStatusChange={async (id: string, status: MessageStatus) => {
                    try {
                      await updateContactMessageStatus(id, status);
                      await loadAdminWorkspace();
                      notify('success', 'Message status updated.');
                    } catch (err) {
                      notify('error', err instanceof Error ? err.message : 'Update failed.');
                    }
                  }}
                  onDelete={(msg) =>
                    setPendingDelete({ kind: 'message', id: msg.id, label: msg.subject })
                  }
                />
              )}
            </>
          )}
        </main>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Confirm Deletion"
        message={
          pendingDelete
            ? `Are you sure you want to permanently delete "${pendingDelete.label}"? This action cannot be undone.`
            : ''
        }
        busy={deleteBusy}
        onConfirm={() => void executePendingDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
