import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { getUiStrings, toOdiaDigits, type UiLang } from '../i18n/translations';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  uiLang: UiLang;
}

const SHORTCUT_GROUPS_EN = [
  {
    title: 'DTH Remote & Zapping',
    items: [
      { keys: ['0', '–', '9'], action: 'Enter channel number directly' },
      { keys: ['↑', '↓'], action: 'Previous / Next available channel' },
      { keys: ['PgUp', 'PgDn'], action: 'Channel Up / Channel Down' },
      { keys: ['Enter'], action: 'Confirm channel number entry' },
      { keys: ['L'], action: 'Jump back to previous channel' },
      { keys: ['B'], action: 'Toggle Favorite on current channel' },
    ],
  },
  {
    title: 'Custom Player Controls',
    items: [
      { keys: ['Space', 'K'], action: 'Play / Pause live stream' },
      { keys: ['M'], action: 'Mute / Unmute audio' },
      { keys: ['+', '-'], action: 'Increase / Decrease volume' },
      { keys: ['S'], action: 'Cycle multiple .m3u8 streams' },
      { keys: ['A'], action: 'Cycle aspect ratio' },
      { keys: ['F'], action: 'Toggle Fullscreen' },
      { keys: ['V'], action: 'Picture-in-Picture mode' },
    ],
  },
  {
    title: 'Guide & Interface',
    items: [
      { keys: ['G'], action: 'Show / Hide Channel Guide panel' },
      { keys: ['/'], action: 'Focus channel search input' },
      { keys: ['I'], action: 'Toggle DTH Channel Info banner' },
      { keys: ['?'], action: 'Open or close this shortcuts guide' },
      { keys: ['Esc'], action: 'Close overlay or clear input' },
    ],
  },
];

const SHORTCUT_GROUPS_OR = [
  {
    title: 'ଡିଟିଏଚ୍ ରିମୋଟ୍ ଓ ଚ୍ୟାନେଲ୍ ପରିବର୍ତ୍ତନ',
    items: [
      { keys: [toOdiaDigits('0'), '–', toOdiaDigits('9')], action: 'ସିଧାସଳଖ ଚ୍ୟାନେଲ୍ ନମ୍ବର ଦିଅନ୍ତୁ' },
      { keys: ['↑', '↓'], action: 'ପୂର୍ବ / ପରବର୍ତ୍ତୀ ଉପଲବ୍ଧ ଚ୍ୟାନେଲ୍' },
      { keys: ['PgUp', 'PgDn'], action: 'ଚ୍ୟାନେଲ୍ ଉପରକୁ / ତଳକୁ' },
      { keys: ['Enter'], action: 'ଚ୍ୟାନେଲ୍ ନମ୍ବର ନିଶ୍ଚିତ କରନ୍ତୁ' },
      { keys: ['L'], action: 'ପୂର୍ବ ଚ୍ୟାନେଲ୍କୁ ଫେରନ୍ତୁ' },
      { keys: ['B'], action: 'ପସନ୍ଦ ଚ୍ୟାନେଲ୍ରେ ଯୋଡ଼ନ୍ତୁ କିମ୍ବା କାଢ଼ନ୍ତୁ' },
    ],
  },
  {
    title: 'ପ୍ଲେୟାର୍ ନିୟନ୍ତ୍ରଣ',
    items: [
      { keys: ['Space', 'K'], action: 'ଲାଇଭ୍ ଷ୍ଟ୍ରିମ୍ ଚଲାନ୍ତୁ କିମ୍ବା ରୋକନ୍ତୁ' },
      { keys: ['M'], action: 'ଅଡିଓ ମ୍ୟୁଟ୍ / ଅନମ୍ୟୁଟ୍ କରନ୍ତୁ' },
      { keys: ['+', '-'], action: 'ଭଲ୍ୟୁମ୍ ବଢ଼ାନ୍ତୁ / କମାନ୍ତୁ' },
      { keys: ['S'], action: 'ଏକାଧିକ ଷ୍ଟ୍ରିମ୍ ମଧ୍ୟରେ ବଦଳାନ୍ତୁ' },
      { keys: ['A'], action: 'ସ୍କ୍ରିନ୍ ଅନୁପାତ ବଦଳାନ୍ତୁ' },
      { keys: ['F'], action: 'ଫୁଲ୍ ସ୍କ୍ରିନ୍ ମୋଡ୍' },
      { keys: ['V'], action: 'ପିକ୍ଚର୍-ଇନ୍-ପିକ୍ଚର୍ ମୋଡ୍' },
    ],
  },
  {
    title: 'ଗାଇଡ୍ ଓ ଇଣ୍ଟରଫେସ୍',
    items: [
      { keys: ['G'], action: 'ଚ୍ୟାନେଲ୍ ଗାଇଡ୍ ଦେଖାନ୍ତୁ କିମ୍ବା ଲୁଚାନ୍ତୁ' },
      { keys: ['/'], action: 'ଚ୍ୟାନେଲ୍ ସର୍ଚ୍ଚ ବାକ୍ସକୁ ଯାଆନ୍ତୁ' },
      { keys: ['I'], action: 'ଚ୍ୟାନେଲ୍ ସୂଚନା ବ୍ୟାନର୍ ଦେଖାନ୍ତୁ' },
      { keys: ['?'], action: 'ସର୍ଟକଟ୍ ସୂଚନା ଖୋଲନ୍ତୁ କିମ୍ବା ବନ୍ଦ କରନ୍ତୁ' },
      { keys: ['Esc'], action: 'ଓଭରଲେ ବନ୍ଦ କରନ୍ତୁ' },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose, uiLang }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const t = getUiStrings(uiLang);
  const groups = uiLang === 'or' ? SHORTCUT_GROUPS_OR : SHORTCUT_GROUPS_EN;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#131720] border border-slate-800 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <Keyboard className="w-5 h-5 text-sky-400" />
            <h2 id="shortcuts-modal-title" className="text-lg font-semibold text-slate-100">
              {uiLang === 'or' ? 'ଡିଟିଏଚ୍ କିବୋର୍ଡ୍ ରିମୋଟ୍ ଓ ସର୍ଟକଟ୍' : 'DTH Keyboard Remote & Shortcuts'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6 max-h-[75vh] overflow-y-auto">
          {groups.map((group) => (
            <div key={group.title} className="space-y-3">
              <h3 className="text-xs font-semibold tracking-wide text-sky-400">
                {group.title}
              </h3>
              <ul className="space-y-2.5">
                {group.items.map((item) => (
                  <li
                    key={item.action}
                    className="flex items-start justify-between gap-3 text-sm border-b border-slate-800/70 pb-2 last:border-none"
                  >
                    <span className="text-slate-300 leading-snug">{item.action}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <kbd
                          key={`${k}-${idx}`}
                          className="px-2 py-0.5 text-xs font-mono-tabular bg-slate-900 border border-slate-700 text-slate-200 rounded"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="px-6 py-3.5 bg-[#0F131B] border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>
            {uiLang === 'or'
              ? 'ସର୍ଚ୍ଚ ବାକ୍ସରେ ଟାଇପ୍ କରିବା ସମୟରେ କିବୋର୍ଡ୍ ସର୍ଟକଟ୍ ଅସ୍ଥାୟୀ ଭାବେ ବନ୍ଦ ରହେ।'
              : 'Keyboard remote shortcuts pause automatically while typing in search or filter fields.'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-medium hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
          >
            {t.done}
          </button>
        </div>
      </div>
    </div>
  );
};
