import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { NavLinkItem, SiteSettings, SocialLinkItem } from '../../types';
import { createClientId, FIELD_LIMITS } from '../../utils/sanitize';

interface SettingsManagerProps {
  settings: SiteSettings;
  onSave: (next: SiteSettings) => Promise<void>;
}

export const SettingsManager: React.FC<SettingsManagerProps> = ({ settings, onSave }) => {
  const [form, setForm] = useState<SiteSettings>(settings);
  const [saving, setSaving] = useState(false);

  const updateNavLink = (id: string, patch: Partial<NavLinkItem>) => {
    setForm({
      ...form,
      navLinks: form.navLinks.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    });
  };

  const updateFooterLink = (id: string, patch: Partial<NavLinkItem>) => {
    setForm({
      ...form,
      footerLinks: form.footerLinks.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    });
  };

  const updateSocial = (id: string, patch: Partial<SocialLinkItem>) => {
    setForm({
      ...form,
      socialLinks: form.socialLinks.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
      <div className="bg-white border border-[#E4E5E9] rounded-lg p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#111318]">General Site Settings</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1">Site Name</label>
            <input
              type="text"
              required
              maxLength={80}
              value={form.siteName}
              onChange={(e) => setForm({ ...form, siteName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#D4D7DE] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1">Contact Email</label>
            <input
              type="email"
              required
              maxLength={160}
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#D4D7DE] rounded-md"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#111318] mb-1">Tagline</label>
          <input
            type="text"
            maxLength={180}
            value={form.tagline}
            onChange={(e) => setForm({ ...form, tagline: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[#D4D7DE] rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#111318] mb-1">Meta Description</label>
          <textarea
            rows={2}
            maxLength={400}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[#D4D7DE] rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#111318] mb-1">Homepage Hero Heading</label>
          <input
            type="text"
            maxLength={160}
            value={form.heroHeading}
            onChange={(e) => setForm({ ...form, heroHeading: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[#D4D7DE] rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#111318] mb-1">Homepage Hero Subheading</label>
          <textarea
            rows={2}
            maxLength={360}
            value={form.heroSubheading}
            onChange={(e) => setForm({ ...form, heroSubheading: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[#D4D7DE] rounded-md"
          />
        </div>
      </div>

      {/* Navigation Links */}
      <div className="bg-white border border-[#E4E5E9] rounded-lg p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-[#111318]">Header Navigation Links</h3>
          <button
            type="button"
            disabled={form.navLinks.length >= FIELD_LIMITS.navLinksMax}
            onClick={() =>
              setForm({
                ...form,
                navLinks: [
                  ...form.navLinks,
                  { id: createClientId('nav'), label: 'New Link', href: '/' },
                ],
              })
            }
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#D4D7DE] rounded-md hover:bg-[#F2F3F5] cursor-pointer disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Link
          </button>
        </div>
        {form.navLinks.map((item) => (
          <div key={item.id} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
            <input
              type="text"
              value={item.label}
              onChange={(e) => updateNavLink(item.id, { label: e.target.value })}
              placeholder="Label"
              className="flex-1 px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
            />
            <input
              type="text"
              value={item.href}
              onChange={(e) => updateNavLink(item.id, { href: e.target.value })}
              placeholder="/category/..."
              className="flex-1 px-3 py-2 font-mono text-xs border border-[#D4D7DE] rounded-md"
            />
            <button
              type="button"
              onClick={() =>
                setForm({ ...form, navLinks: form.navLinks.filter((n) => n.id !== item.id) })
              }
              aria-label={`Remove ${item.label}`}
              className="p-2 text-[#B91C1C] cursor-pointer self-end sm:self-auto"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Footer Links */}
      <div className="bg-white border border-[#E4E5E9] rounded-lg p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-[#111318]">Footer Useful Links</h3>
          <button
            type="button"
            disabled={form.footerLinks.length >= FIELD_LIMITS.footerLinksMax}
            onClick={() =>
              setForm({
                ...form,
                footerLinks: [
                  ...form.footerLinks,
                  { id: createClientId('foot'), label: 'New Page', href: '/about' },
                ],
              })
            }
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#D4D7DE] rounded-md hover:bg-[#F2F3F5] cursor-pointer disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Link
          </button>
        </div>
        {form.footerLinks.map((item) => (
          <div key={item.id} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
            <input
              type="text"
              value={item.label}
              onChange={(e) => updateFooterLink(item.id, { label: e.target.value })}
              placeholder="Label"
              className="flex-1 px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
            />
            <input
              type="text"
              value={item.href}
              onChange={(e) => updateFooterLink(item.id, { href: e.target.value })}
              placeholder="/about"
              className="flex-1 px-3 py-2 font-mono text-xs border border-[#D4D7DE] rounded-md"
            />
            <button
              type="button"
              onClick={() =>
                setForm({ ...form, footerLinks: form.footerLinks.filter((n) => n.id !== item.id) })
              }
              aria-label={`Remove ${item.label}`}
              className="p-2 text-[#B91C1C] cursor-pointer self-end sm:self-auto"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Social Links */}
      <div className="bg-white border border-[#E4E5E9] rounded-lg p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-[#111318]">Social Links</h3>
          <button
            type="button"
            disabled={form.socialLinks.length >= FIELD_LIMITS.socialLinksMax}
            onClick={() =>
              setForm({
                ...form,
                socialLinks: [
                  ...form.socialLinks,
                  { id: createClientId('soc'), platform: 'YouTube', url: 'https://youtube.com' },
                ],
              })
            }
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#D4D7DE] rounded-md hover:bg-[#F2F3F5] cursor-pointer disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Social
          </button>
        </div>
        {form.socialLinks.map((item) => (
          <div key={item.id} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
            <input
              type="text"
              value={item.platform}
              onChange={(e) => updateSocial(item.id, { platform: e.target.value })}
              placeholder="Platform"
              className="flex-1 px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
            />
            <input
              type="url"
              value={item.url}
              onChange={(e) => updateSocial(item.id, { url: e.target.value })}
              placeholder="https://..."
              className="flex-1 px-3 py-2 font-mono text-xs border border-[#D4D7DE] rounded-md"
            />
            <button
              type="button"
              onClick={() =>
                setForm({ ...form, socialLinks: form.socialLinks.filter((s) => s.id !== item.id) })
              }
              aria-label={`Remove ${item.platform}`}
              className="p-2 text-[#B91C1C] cursor-pointer self-end sm:self-auto"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      <button
        type="submit"
        disabled={saving}
        className="px-6 py-2.5 text-sm font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors cursor-pointer disabled:opacity-50"
      >
        {saving ? 'Saving Settings...' : 'Save Site Settings'}
      </button>
    </form>
  );
};
