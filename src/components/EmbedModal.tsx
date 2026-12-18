import React, { useState } from 'react';
import { Check, Code2, Copy, ExternalLink, X } from 'lucide-react';
import type { ChannelRecord } from '../types/iptv';
import { buildChannelRoutePath } from '../utils/iptvData';
import { getUiStrings, type UiLang } from '../i18n/translations';

interface EmbedModalProps {
  open: boolean;
  onClose: () => void;
  channel: ChannelRecord | null;
  uiLang: UiLang;
}

const CANONICAL_ORIGIN = 'https://auradth.cv';

export const EmbedModal: React.FC<EmbedModalProps> = ({ open, onClose, channel, uiLang }) => {
  const [copied, setCopied] = useState(false);
  const t = getUiStrings(uiLang);

  if (!open || !channel) return null;

  const embedPath = buildChannelRoutePath(channel, true);
  const embedSrc = `${CANONICAL_ORIGIN}${embedPath}`;
  const localPreviewPath = embedPath;
  const iframeCode = `<iframe src="${embedSrc}" width="100%" height="480" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${channel.name} — AuraDTH"></iframe>`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(iframeCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="embed-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#131720] border border-slate-800 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <Code2 className="w-5 h-5 text-sky-400" />
            <h2 id="embed-modal-title" className="text-lg font-semibold text-slate-100">
              {t.embedTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="text-sm text-slate-300">{t.embedDesc}</div>

          <div className="rounded-lg bg-[#0B0D12] border border-slate-800 p-3 text-xs font-mono-tabular text-sky-300 break-all select-all">
            {iframeCode}
          </div>

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <a
              href={localPreviewPath}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{embedPath}</span>
            </a>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? t.copied : t.copyCode}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
