import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_TAGS,
  SAMPLE_POSTS,
} from '../data/seedData';
import type {
  ActivityEntityType,
  ActivityLog,
  Category,
  ContactMessage,
  MessageStatus,
  Post,
  SiteSettings,
  StaffRole,
  StaffUser,
  Tag,
} from '../types';
import { createClientId, FIELD_LIMITS, isSafeUrl, sanitizeRichHtml, toSlug } from '../utils/sanitize';

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

export async function fetchPublicPosts(max = 50): Promise<Post[]> {
  const path = 'posts';
  try {
    const q = query(
      collection(db, path),
      where('status', '==', 'published'),
      orderBy('publishedAt', 'desc'),
      limit(max)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));
  } catch (err) {
    console.warn('Public posts query fell back (check index or empty DB):', err);
    try {
      const qFallback = query(
        collection(db, path),
        where('status', '==', 'published'),
        limit(max)
      );
      const snap = await getDocs(qFallback);
      const list = snap.docs.map((d) => ({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));
      return list.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    } catch (innerErr) {
      console.warn('Unable to load public posts from Firestore:', innerErr);
      return [];
    }
  }
}

export async function fetchAllPostsForStaff(max = 100): Promise<Post[]> {
  const path = 'posts';
  try {
    const q = query(collection(db, path), orderBy('publishedAt', 'desc'), limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));
  } catch {
    try {
      const qFallback = query(collection(db, path), limit(max));
      const snap = await getDocs(qFallback);
      const list = snap.docs.map((d) => ({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));
      return list.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }
}

export async function fetchCategories(): Promise<Category[]> {
  const path = 'categories';
  try {
    const q = query(collection(db, path), orderBy('order', 'asc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Omit<Category, 'id'>), id: d.id }));
  } catch {
    try {
      const snap = await getDocs(query(collection(db, path), limit(40)));
      return snap.docs
        .map((d) => ({ ...(d.data() as Omit<Category, 'id'>), id: d.id }))
        .sort((a, b) => a.order - b.order);
    } catch (err) {
      console.warn('Categories fetch error:', err);
      return [];
    }
  }
}

export async function fetchTags(): Promise<Tag[]> {
  const path = 'tags';
  try {
    const snap = await getDocs(query(collection(db, path), limit(60)));
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<Tag, 'id'>), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.warn('Tags fetch error:', err);
    return [];
  }
}

export async function fetchSiteSettings(): Promise<SiteSettings | null> {
  const path = 'siteSettings/general';
  try {
    const snap = await getDoc(doc(db, 'siteSettings', 'general'));
    if (!snap.exists()) return null;
    return snap.data() as SiteSettings;
  } catch (err) {
    console.warn('Site settings fetch warning:', err);
    return null;
  }
}

export async function fetchMyStaffProfile(uid: string): Promise<StaffUser | null> {
  try {
    const snap = await getDoc(doc(db, 'staffUsers', uid));
    if (!snap.exists()) return null;
    return { ...(snap.data() as Omit<StaffUser, 'id'>), id: snap.id };
  } catch {
    return null;
  }
}

export async function fetchAllStaffUsers(): Promise<StaffUser[]> {
  const path = 'staffUsers';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<StaffUser, 'id'>), id: d.id }))
      .sort((a, b) => a.email.localeCompare(b.email));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchContactMessages(): Promise<ContactMessage[]> {
  const path = 'contactMessages';
  try {
    const snap = await getDocs(query(collection(db, path), limit(60)));
    return snap.docs.map((d) => ({ ...(d.data() as Omit<ContactMessage, 'id'>), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchActivityLogs(): Promise<ActivityLog[]> {
  const path = 'activityLogs';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(30)));
    return snap.docs.map((d) => ({ ...(d.data() as Omit<ActivityLog, 'id'>), id: d.id }));
  } catch {
    try {
      const snap = await getDocs(query(collection(db, path), limit(30)));
      return snap.docs.map((d) => ({ ...(d.data() as Omit<ActivityLog, 'id'>), id: d.id }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }
}

export async function logActivity(params: {
  actorUid: string;
  actorName: string;
  action: string;
  entityType: ActivityEntityType;
  entityId: string;
  entityTitle: string;
}): Promise<void> {
  const id = createClientId('act');
  try {
    await setDoc(doc(db, 'activityLogs', id), {
      actorUid: params.actorUid,
      actorName: clampString(params.actorName, 100),
      action: clampString(params.action, 80),
      entityType: params.entityType,
      entityId: clampString(params.entityId, 128),
      entityTitle: clampString(params.entityTitle, 200),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log write skipped:', err);
  }
}

export async function savePostToDb(
  postInput: Omit<Post, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actorUid: string,
  actorName: string,
  isAdminRole: boolean
): Promise<void> {
  const cleanId = postInput.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || createClientId('post');
  const path = `posts/${cleanId}`;
  const cleanSlug = toSlug(postInput.slug || postInput.title) || cleanId;
  const cleanImage = isSafeUrl(postInput.featuredImage) ? postInput.featuredImage.trim() : '';
  const cleanVideo = postInput.featuredVideoUrl && isSafeUrl(postInput.featuredVideoUrl)
    ? postInput.featuredVideoUrl.trim()
    : '';
  const cleanHtml = sanitizeRichHtml(postInput.contentHtml || '<p></p>');
  const cleanTags = postInput.tags
    .map((t) => toSlug(t))
    .filter(Boolean)
    .slice(0, FIELD_LIMITS.tagsMax);

  const cleanPrompts = (postInput.promptBlocks || []).slice(0, FIELD_LIMITS.promptBlocksMax).map((p) => ({
    id: p.id || createClientId('pb'),
    label: clampString(p.label || 'Prompt', 120),
    model: clampString(p.model || 'Universal', 80),
    prompt: clampString(p.prompt || '', 4000),
    negativePrompt: clampString(p.negativePrompt || '', 1500),
  }));

  const cleanResources = (postInput.resources || []).slice(0, FIELD_LIMITS.resourcesMax).map((r) => ({
    id: r.id || createClientId('res'),
    label: clampString(r.label || 'Resource', 120),
    url: isSafeUrl(r.url) ? r.url.trim() : '/',
    fileType: clampString(r.fileType || 'Link', 40),
    sizeLabel: clampString(r.sizeLabel || 'Web', 40),
  }));

  try {
    if (isNew) {
      const docData: Record<string, unknown> = {
        slug: cleanSlug,
        title: clampString(postInput.title, FIELD_LIMITS.titleMax),
        excerpt: clampString(postInput.excerpt, FIELD_LIMITS.excerptMax),
        contentHtml: cleanHtml.slice(0, FIELD_LIMITS.contentMax) || '<p></p>',
        categoryId: postInput.categoryId,
        categorySlug: toSlug(postInput.categorySlug),
        categoryName: clampString(postInput.categoryName, FIELD_LIMITS.categoryNameMax),
        tags: cleanTags,
        featuredImage: cleanImage,
        featuredVideoUrl: cleanVideo,
        authorName: clampString(postInput.authorName || actorName, 100),
        authorUid: actorUid,
        status: postInput.status,
        isFeatured: isAdminRole ? Boolean(postInput.isFeatured) : false,
        showInRecent: isAdminRole ? Boolean(postInput.showInRecent) : true,
        views: Math.max(0, Number(postInput.views) || 0),
        readTimeMinutes: Math.max(1, Math.min(180, Number(postInput.readTimeMinutes) || 3)),
        seoTitle: clampString(postInput.seoTitle || '', FIELD_LIMITS.seoTitleMax),
        seoDescription: clampString(postInput.seoDescription || '', FIELD_LIMITS.seoDescMax),
        promptBlocks: cleanPrompts,
        resources: cleanResources,
        publishedAt: postInput.publishedAt || new Date().toISOString().slice(0, 10),
        scheduledFor: postInput.scheduledFor || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'posts', cleanId), docData);
      await logActivity({
        actorUid,
        actorName,
        action: `Created post (${postInput.status})`,
        entityType: 'post',
        entityId: cleanId,
        entityTitle: postInput.title,
      });
    } else {
      const updateData: Record<string, unknown> = {
        slug: cleanSlug,
        title: clampString(postInput.title, FIELD_LIMITS.titleMax),
        excerpt: clampString(postInput.excerpt, FIELD_LIMITS.excerptMax),
        contentHtml: cleanHtml.slice(0, FIELD_LIMITS.contentMax) || '<p></p>',
        categoryId: postInput.categoryId,
        categorySlug: toSlug(postInput.categorySlug),
        categoryName: clampString(postInput.categoryName, FIELD_LIMITS.categoryNameMax),
        tags: cleanTags,
        featuredImage: cleanImage,
        featuredVideoUrl: cleanVideo,
        authorName: clampString(postInput.authorName || actorName, 100),
        status: postInput.status,
        readTimeMinutes: Math.max(1, Math.min(180, Number(postInput.readTimeMinutes) || 3)),
        seoTitle: clampString(postInput.seoTitle || '', FIELD_LIMITS.seoTitleMax),
        seoDescription: clampString(postInput.seoDescription || '', FIELD_LIMITS.seoDescMax),
        promptBlocks: cleanPrompts,
        resources: cleanResources,
        publishedAt: postInput.publishedAt || new Date().toISOString().slice(0, 10),
        scheduledFor: postInput.scheduledFor || '',
        updatedAt: serverTimestamp(),
      };
      if (isAdminRole) {
        updateData.isFeatured = Boolean(postInput.isFeatured);
        updateData.showInRecent = Boolean(postInput.showInRecent);
        updateData.views = Math.max(0, Number(postInput.views) || 0);
      }
      await updateDoc(doc(db, 'posts', cleanId), updateData);
      await logActivity({
        actorUid,
        actorName,
        action: `Updated post (${postInput.status})`,
        entityType: 'post',
        entityId: cleanId,
        entityTitle: postInput.title,
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deletePostFromDb(
  postId: string,
  title: string,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId));
    await logActivity({
      actorUid,
      actorName,
      action: 'Deleted post',
      entityType: 'post',
      entityId: postId,
      entityTitle: title,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveCategoryToDb(
  cat: Omit<Category, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `categories/${cat.id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'categories', cat.id), {
        slug: toSlug(cat.slug || cat.name),
        name: clampString(cat.name, FIELD_LIMITS.categoryNameMax),
        description: clampString(cat.description, FIELD_LIMITS.categoryDescMax),
        order: Math.max(0, Math.min(1000, Number(cat.order) || 1)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'categories', cat.id), {
        slug: toSlug(cat.slug || cat.name),
        name: clampString(cat.name, FIELD_LIMITS.categoryNameMax),
        description: clampString(cat.description, FIELD_LIMITS.categoryDescMax),
        order: Math.max(0, Math.min(1000, Number(cat.order) || 1)),
        updatedAt: serverTimestamp(),
      });
    }
    await logActivity({
      actorUid,
      actorName,
      action: isNew ? 'Created category' : 'Updated category',
      entityType: 'category',
      entityId: cat.id,
      entityTitle: cat.name,
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCategoryFromDb(
  catId: string,
  name: string,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `categories/${catId}`;
  try {
    await deleteDoc(doc(db, 'categories', catId));
    await logActivity({
      actorUid,
      actorName,
      action: 'Deleted category',
      entityType: 'category',
      entityId: catId,
      entityTitle: name,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveTagToDb(
  tag: Omit<Tag, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `tags/${tag.id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'tags', tag.id), {
        slug: toSlug(tag.slug || tag.name),
        name: clampString(tag.name, FIELD_LIMITS.tagNameMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'tags', tag.id), {
        slug: toSlug(tag.slug || tag.name),
        name: clampString(tag.name, FIELD_LIMITS.tagNameMax),
        updatedAt: serverTimestamp(),
      });
    }
    await logActivity({
      actorUid,
      actorName,
      action: isNew ? 'Created tag' : 'Updated tag',
      entityType: 'tag',
      entityId: tag.id,
      entityTitle: tag.name,
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteTagFromDb(
  tagId: string,
  name: string,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `tags/${tagId}`;
  try {
    await deleteDoc(doc(db, 'tags', tagId));
    await logActivity({
      actorUid,
      actorName,
      action: 'Deleted tag',
      entityType: 'tag',
      entityId: tagId,
      entityTitle: name,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveSiteSettingsToDb(
  settings: SiteSettings,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = 'siteSettings/general';
  try {
    await setDoc(doc(db, 'siteSettings', 'general'), {
      siteName: clampString(settings.siteName || 'Prem Editor', 80),
      tagline: clampString(settings.tagline, 180),
      description: clampString(settings.description, 400),
      heroHeading: clampString(settings.heroHeading, 160),
      heroSubheading: clampString(settings.heroSubheading, 360),
      contactEmail: clampString(settings.contactEmail, 160),
      navLinks: settings.navLinks.slice(0, FIELD_LIMITS.navLinksMax).map((l) => ({
        id: l.id || createClientId('nav'),
        label: clampString(l.label, 40),
        href: isSafeUrl(l.href) ? l.href.trim() : '/',
      })),
      footerLinks: settings.footerLinks.slice(0, FIELD_LIMITS.footerLinksMax).map((l) => ({
        id: l.id || createClientId('foot'),
        label: clampString(l.label, 40),
        href: isSafeUrl(l.href) ? l.href.trim() : '/',
      })),
      socialLinks: settings.socialLinks.slice(0, FIELD_LIMITS.socialLinksMax).map((s) => ({
        id: s.id || createClientId('soc'),
        platform: clampString(s.platform, 40),
        url: isSafeUrl(s.url) ? s.url.trim() : 'https://example.com',
      })),
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actorUid,
      actorName,
      action: 'Updated site settings',
      entityType: 'settings',
      entityId: 'general',
      entityTitle: settings.siteName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveStaffUserToDb(
  staff: { uid: string; email: string; displayName: string; role: StaffRole; active: boolean },
  isNew: boolean,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `staffUsers/${staff.uid}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'staffUsers', staff.uid), {
        uid: staff.uid,
        email: clampString(staff.email.toLowerCase(), 180),
        displayName: clampString(staff.displayName, 100),
        role: staff.role,
        active: Boolean(staff.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'staffUsers', staff.uid), {
        email: clampString(staff.email.toLowerCase(), 180),
        displayName: clampString(staff.displayName, 100),
        role: staff.role,
        active: Boolean(staff.active),
        updatedAt: serverTimestamp(),
      });
    }
    await logActivity({
      actorUid,
      actorName,
      action: isNew ? `Added ${staff.role}` : `Updated ${staff.role} role`,
      entityType: 'staff',
      entityId: staff.uid,
      entityTitle: staff.email,
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteStaffUserFromDb(
  uid: string,
  email: string,
  actorUid: string,
  actorName: string
): Promise<void> {
  const path = `staffUsers/${uid}`;
  try {
    await deleteDoc(doc(db, 'staffUsers', uid));
    await logActivity({
      actorUid,
      actorName,
      action: 'Removed staff member',
      entityType: 'staff',
      entityId: uid,
      entityTitle: email,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function submitContactMessage(payload: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const id = createClientId('msg');
  const path = `contactMessages/${id}`;
  try {
    await setDoc(doc(db, 'contactMessages', id), {
      name: clampString(payload.name, 100),
      email: clampString(payload.email, 180),
      subject: clampString(payload.subject, 160),
      message: clampString(payload.message, FIELD_LIMITS.messageMax),
      status: 'new',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateContactMessageStatus(
  id: string,
  status: MessageStatus
): Promise<void> {
  const path = `contactMessages/${id}`;
  try {
    await updateDoc(doc(db, 'contactMessages', id), { status });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteContactMessage(id: string): Promise<void> {
  const path = `contactMessages/${id}`;
  try {
    await deleteDoc(doc(db, 'contactMessages', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Explicit admin-triggered seed import (never runs automatically on mount)
export async function seedInitialContentToDb(actorUid: string, actorName: string): Promise<void> {
  const batch = writeBatch(db);

  for (const cat of DEFAULT_CATEGORIES) {
    batch.set(doc(db, 'categories', cat.id), {
      slug: cat.slug,
      name: cat.name,
      description: cat.description,
      order: cat.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const tag of DEFAULT_TAGS) {
    batch.set(doc(db, 'tags', tag.id), {
      slug: tag.slug,
      name: tag.name,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'siteSettings', 'general'), {
    siteName: DEFAULT_SITE_SETTINGS.siteName,
    tagline: DEFAULT_SITE_SETTINGS.tagline,
    description: DEFAULT_SITE_SETTINGS.description,
    heroHeading: DEFAULT_SITE_SETTINGS.heroHeading,
    heroSubheading: DEFAULT_SITE_SETTINGS.heroSubheading,
    contactEmail: DEFAULT_SITE_SETTINGS.contactEmail,
    navLinks: DEFAULT_SITE_SETTINGS.navLinks,
    footerLinks: DEFAULT_SITE_SETTINGS.footerLinks,
    socialLinks: DEFAULT_SITE_SETTINGS.socialLinks,
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  });

  // Seed up to 10 sample posts atomically (matches Firestore rules)
  for (const post of SAMPLE_POSTS) {
    batch.set(doc(db, 'posts', post.id), {
      slug: post.slug,
      title: post.title,
      excerpt: post.excerpt,
      contentHtml: sanitizeRichHtml(post.contentHtml),
      categoryId: post.categoryId,
      categorySlug: post.categorySlug,
      categoryName: post.categoryName,
      tags: post.tags,
      featuredImage: post.featuredImage,
      featuredVideoUrl: post.featuredVideoUrl || '',
      authorName: post.authorName,
      authorUid: actorUid,
      status: post.status,
      isFeatured: post.isFeatured,
      showInRecent: post.showInRecent,
      views: post.views,
      readTimeMinutes: post.readTimeMinutes,
      seoTitle: post.seoTitle || '',
      seoDescription: post.seoDescription || '',
      promptBlocks: post.promptBlocks,
      resources: post.resources,
      publishedAt: post.publishedAt,
      scheduledFor: post.scheduledFor || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    await logActivity({
      actorUid,
      actorName,
      action: 'Imported sample catalog (10 posts, 5 categories)',
      entityType: 'settings',
      entityId: 'general',
      entityTitle: 'Prem Editor Seed Data',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch-seed');
  }
}
