import React, { useRef, useState } from 'react';
import {
  Bold,
  Code,
  Eye,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Video,
} from 'lucide-react';
import { getSafeVideoEmbedUrl, isSafeUrl, sanitizeRichHtml } from '../../utils/sanitize';

interface RichTextEditorProps {
  value: string;
  onChange: (nextHtml: string) => void;
  onRequestPromptBlock?: () => void;
}

type InsertDialogType = 'link' | 'image' | 'video' | null;

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  onRequestPromptBlock,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [dialog, setDialog] = useState<InsertDialogType>(null);
  const [dialogUrl, setDialogUrl] = useState('');
  const [dialogLabel, setDialogLabel] = useState('');
  const [dialogError, setDialogError] = useState('');

  const wrapSelection = (before: string, after: string, placeholder: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}\n${before}${placeholder}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || placeholder;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    }, 0);
  };

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}\n${snippet}\n`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = value.slice(0, start) + snippet + value.slice(end);
    onChange(next);
    setTimeout(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const openDialog = (type: InsertDialogType) => {
    setDialog(type);
    setDialogUrl('');
    setDialogLabel('');
    setDialogError('');
  };

  const handleDialogInsert = () => {
    setDialogError('');
    const url = dialogUrl.trim();
    if (!url) {
      setDialogError('Please enter a URL.');
      return;
    }

    if (dialog === 'link') {
      if (!isSafeUrl(url)) {
        setDialogError('Only http://, https://, or relative / links are allowed.');
        return;
      }
      const label = (dialogLabel.trim() || url).replace(/[<>]/g, '');
      const safeUrl = url.replace(/"/g, '&quot;');
      insertSnippet(`<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`);
      setDialog(null);
      return;
    }

    if (dialog === 'image') {
      if (!isSafeUrl(url)) {
        setDialogError('Only http://, https://, or relative / image paths are allowed.');
        return;
      }
      const alt = (dialogLabel.trim() || 'Article illustration').replace(/"/g, '&quot;');
      const safeUrl = url.replace(/"/g, '&quot;');
      insertSnippet(`\n<figure>\n  <img src="${safeUrl}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer" />\n  <figcaption>${alt}</figcaption>\n</figure>\n`);
      setDialog(null);
      return;
    }

    if (dialog === 'video') {
      const embed = getSafeVideoEmbedUrl(url);
      if (!embed) {
        setDialogError('Please enter a valid YouTube or Vimeo URL.');
        return;
      }
      const title = (dialogLabel.trim() || 'Embedded video').replace(/"/g, '&quot;');
      insertSnippet(
        `\n<div class="my-6 aspect-video rounded-lg overflow-hidden border border-[#E4E5E9]"><iframe src="${embed}" title="${title}" loading="lazy" allowfullscreen class="w-full h-full border-0"></iframe></div>\n`
      );
      setDialog(null);
    }
  };

  const toolbarButtons = [
    { label: 'Heading 2', icon: Heading2, action: () => wrapSelection('\n<h2>', '</h2>\n', 'Section heading') },
    { label: 'Heading 3', icon: Heading3, action: () => wrapSelection('\n<h3>', '</h3>\n', 'Subheading') },
    { label: 'Bold', icon: Bold, action: () => wrapSelection('<strong>', '</strong>', 'important text') },
    { label: 'Italic', icon: Italic, action: () => wrapSelection('<em>', '</em>', 'emphasized text') },
    {
      label: 'Bullet List',
      icon: List,
      action: () => insertSnippet('\n<ul>\n  <li>First point</li>\n  <li>Second point</li>\n</ul>\n'),
    },
    {
      label: 'Numbered List',
      icon: ListOrdered,
      action: () => insertSnippet('\n<ol>\n  <li>Step one</li>\n  <li>Step two</li>\n</ol>\n'),
    },
    {
      label: 'Blockquote',
      icon: Quote,
      action: () => wrapSelection('\n<blockquote>', '</blockquote>\n', 'Key takeaway quote.'),
    },
    {
      label: 'Code Block',
      icon: Code,
      action: () => wrapSelection('\n<pre><code>', '</code></pre>\n', 'Prompt or command snippet'),
    },
    { label: 'Insert Link', icon: Link2, action: () => openDialog('link') },
    { label: 'Insert Image', icon: ImageIcon, action: () => openDialog('image') },
    { label: 'Embed Video', icon: Video, action: () => openDialog('video') },
  ];

  return (
    <div className="border border-[#D4D7DE] rounded-lg overflow-hidden bg-white">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F4F5F7] border-b border-[#E4E5E9]">
        <div className="flex flex-wrap items-center gap-1">
          {toolbarButtons.map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.label}
                type="button"
                title={btn.label}
                aria-label={btn.label}
                disabled={mode === 'preview'}
                onClick={btn.action}
                className="p-2 rounded text-[#242830] hover:bg-white hover:text-[#1D4ED8] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
          {onRequestPromptBlock && (
            <button
              type="button"
              onClick={onRequestPromptBlock}
              className="ml-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D4D7DE] rounded text-[#1D4ED8] hover:bg-[#EFF6FF] transition-colors cursor-pointer"
            >
              + AI Prompt Block
            </button>
          )}
        </div>

        <div className="inline-flex rounded-md border border-[#D4D7DE] bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setMode('write')}
            className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
              mode === 'write' ? 'bg-[#111318] text-white' : 'text-[#555B66] hover:bg-[#F2F3F5]'
            }`}
          >
            Write
          </button>
          <button
            type="button"
            onClick={() => setMode('preview')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium cursor-pointer ${
              mode === 'preview' ? 'bg-[#111318] text-white' : 'text-[#555B66] hover:bg-[#F2F3F5]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>
        </div>
      </div>

      {/* Inline Insert Dialog */}
      {dialog && (
        <div className="p-4 bg-[#FAFAFA] border-b border-[#E4E5E9] space-y-3">
          <p className="text-xs font-semibold text-[#111318]">
            {dialog === 'link'
              ? 'Insert Link'
              : dialog === 'image'
                ? 'Insert Image'
                : 'Insert YouTube or Vimeo Embed'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="url"
              value={dialogUrl}
              onChange={(e) => setDialogUrl(e.target.value)}
              placeholder={
                dialog === 'video'
                  ? 'https://www.youtube.com/watch?v=...'
                  : 'https://...'
              }
              className="px-3 py-2 text-xs border border-[#D4D7DE] rounded-md bg-white text-[#111318] focus:outline-none focus:border-[#1D4ED8]"
            />
            <input
              type="text"
              value={dialogLabel}
              onChange={(e) => setDialogLabel(e.target.value)}
              placeholder={
                dialog === 'link'
                  ? 'Link text'
                  : dialog === 'image'
                    ? 'Alt text / caption'
                    : 'Video title'
              }
              className="px-3 py-2 text-xs border border-[#D4D7DE] rounded-md bg-white text-[#111318] focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          {dialogError && <p className="text-xs text-[#B91C1C]">{dialogError}</p>}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDialogInsert}
              className="px-3 py-1.5 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] cursor-pointer"
            >
              Insert
            </button>
            <button
              type="button"
              onClick={() => setDialog(null)}
              className="px-3 py-1.5 text-xs font-medium border border-[#D4D7DE] bg-white text-[#111318] rounded-md hover:bg-[#F2F3F5] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      {mode === 'write' ? (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={14}
          placeholder="<p>Write your article content here. Use the toolbar above for headings, lists, links, images, and video embeds.</p>"
          className="w-full p-4 font-mono text-[13px] leading-relaxed text-[#111318] bg-white focus:outline-none resize-y"
        />
      ) : (
        <div
          className="p-6 min-h-[300px] article-prose max-w-none bg-white"
          dangerouslySetInnerHTML={{
            __html: sanitizeRichHtml(value || '<p class="text-[#6B7280]">Nothing to preview yet.</p>'),
          }}
        />
      )}
    </div>
  );
};
