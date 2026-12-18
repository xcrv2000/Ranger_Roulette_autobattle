import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CARDS,
  GAME_TEXTS,
  GUN_RELICS,
  ORDINARY_ACCESSORIES,
  applyGameTextsPatch,
  type CardDef,
  type GunRelicId,
} from '@rr/shared';
import { UI_TEXT, applyUiTextPatch, type UiTextSchema } from '../utils/uiText';

export interface ServerAnnotation {
  id: string;
  screen: string;
  targetLabel: string;
  category: string;
  note: string;
  resolved: boolean;
  createdAt: string;
}

const CATEGORIES = ['布局/防晃', '视觉/美术', '交互逻辑', '文案/词条', '数值/机制'] as const;

const UI_SECTION_LABELS: Record<string, string> = {
  common: '通用',
  title: '首页',
  lab: '研发室',
  battle: '战斗舞台',
  end: '终局结算',
};

const LOCAL_ANN_KEY = 'rr_dev_annotations_fallback_v1';

interface DevAnnotatorDockProps {
  currentScreenLabel: string;
  phoneContainerRef: React.RefObject<HTMLDivElement | null>;
  pickMode: boolean;
  onTogglePickMode: (next: boolean) => void;
  pickedTarget: { screen: string; targetLabel: string } | null;
  onClearPickedTarget: () => void;
  focusCardId: string | null;
  onClearFocusCardId: () => void;
  onTextsUpdated: () => void;
  onQuickJump: (target: 'title' | 'lab_d4' | 'battle_demo' | 'end_demo') => void;
  onCloseMobile?: () => void;
}

export function DevAnnotatorDock({
  currentScreenLabel,
  pickMode,
  onTogglePickMode,
  pickedTarget,
  onClearPickedTarget,
  focusCardId,
  onClearFocusCardId,
  onTextsUpdated,
  onQuickJump,
  onCloseMobile,
}: DevAnnotatorDockProps) {
  const [tab, setTab] = useState<'annotate' | 'cards' | 'accessories' | 'ui'>('annotate');

  // === Annotations state ===
  const [annotations, setAnnotations] = useState<ServerAnnotation[]>([]);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [canWriteSource, setCanWriteSource] = useState(false);
  const [targetLabelInput, setTargetLabelInput] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);

  // === Cards text editor state ===
  const [cardSearch, setCardSearch] = useState('');
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardDraftName, setCardDraftName] = useState('');
  const [cardDraftDesc, setCardDraftDesc] = useState('');

  // === Accessories / Guns / Glossary state ===
  const [subTab, setSubTab] = useState<'accessories' | 'guns' | 'glossary'>('accessories');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemDraftName, setItemDraftName] = useState('');
  const [itemDraftDesc, setItemDraftDesc] = useState('');
  const [itemDraftExtra, setItemDraftExtra] = useState('');

  // === UI Text editor state ===
  const [uiDraft, setUiDraft] = useState<Record<string, Record<string, string>>>(() => {
    const out: Record<string, Record<string, string>> = {};
    for (const key of Object.keys(UI_TEXT) as Array<keyof UiTextSchema>) {
      if (key === '_comment') continue;
      const val = UI_TEXT[key];
      if (val && typeof val === 'object') {
        out[key] = { ...val };
      }
    }
    return out;
  });

  const [saveToast, setSaveToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setSaveToast(msg);
    window.setTimeout(() => setSaveToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  const loadAnnotations = useCallback(async () => {
    try {
      const res = await fetch('/api/dev/annotations');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as {
        entries: ServerAnnotation[];
        canWriteSource?: boolean;
      };
      setAnnotations(data.entries ?? []);
      setServerOnline(true);
      setCanWriteSource(Boolean(data.canWriteSource));
    } catch {
      setServerOnline(false);
      try {
        const raw = localStorage.getItem(LOCAL_ANN_KEY);
        if (raw) setAnnotations(JSON.parse(raw) as ServerAnnotation[]);
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    void loadAnnotations();
  }, [loadAnnotations]);

  // 当外部点击了具体页面元素时，自动切到批注页并填入目标名
  useEffect(() => {
    if (pickedTarget) {
      setTab('annotate');
      setTargetLabelInput(pickedTarget.targetLabel);
    }
  }, [pickedTarget]);

  // 当外部从子弹详情弹窗点击 ✏️ 时，自动跳到子弹文案编辑并选中该子弹
  useEffect(() => {
    if (!focusCardId) return;
    const def = CARDS.find((c) => c.id === focusCardId);
    if (def) {
      setTab('cards');
      setEditingCardId(def.id);
      setCardDraftName(def.name);
      setCardDraftDesc(def.description);
      setCardSearch(def.name);
    }
    onClearFocusCardId();
  }, [focusCardId, onClearFocusCardId]);

  const markdownSummary = useMemo(() => {
    const open = annotations.filter((a) => !a.resolved);
    const lines = ['## 实机批注反馈', ''];
    if (open.length === 0) {
      lines.push('（暂无未处理批注）');
    } else {
      open.forEach((a, idx) => {
        lines.push(`${idx + 1}. **[${a.screen}] ${a.targetLabel}**（${a.category}）：${a.note}`);
      });
    }
    return lines.join('\n');
  }, [annotations]);

  const handleAddAnnotation = async () => {
    const note = noteInput.trim();
    if (!note) return;
    const screen = pickedTarget?.screen || currentScreenLabel;
    const targetLabel = targetLabelInput.trim() || `${currentScreenLabel} · 整体`;
    setSavingNote(true);
    try {
      const res = await fetch('/api/dev/annotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ screen, targetLabel, category, note }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as { entry: ServerAnnotation };
      setAnnotations((prev) => [...prev, data.entry]);
      setServerOnline(true);
      setNoteInput('');
      setTargetLabelInput('');
      onClearPickedTarget();
      showToast('批注已保存到服务器 SQLite 与 dev_annotations.md');
    } catch {
      const localEntry: ServerAnnotation = {
        id: `local_${Date.now()}`,
        screen,
        targetLabel,
        category,
        note,
        resolved: false,
        createdAt: new Date().toISOString(),
      };
      setAnnotations((prev) => {
        const next = [...prev, localEntry];
        try {
          localStorage.setItem(LOCAL_ANN_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setServerOnline(false);
      setNoteInput('');
      setTargetLabelInput('');
      onClearPickedTarget();
      showToast('服务端未连接，已暂存到本地浏览器');
    } finally {
      setSavingNote(false);
    }
  };

  const handleToggleResolved = async (item: ServerAnnotation) => {
    const nextVal = !item.resolved;
    setAnnotations((prev) =>
      prev.map((a) => (a.id === item.id ? { ...a, resolved: nextVal } : a)),
    );
    try {
      await fetch(`/api/dev/annotations/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolved: nextVal }),
      });
    } catch {
      // ignore offline
    }
  };

  const handleDeleteAnnotation = async (id: string) => {
    setAnnotations((prev) => {
      const next = prev.filter((a) => a.id !== id);
      try {
        localStorage.setItem(LOCAL_ANN_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    try {
      await fetch(`/api/dev/annotations/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      // ignore offline
    }
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdownSummary);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = markdownSummary;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedMd(true);
    window.setTimeout(() => setCopiedMd(false), 1600);
  };

  const persistGameTextsToServer = async () => {
    try {
      const res = await fetch('/api/dev/texts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameTexts: GAME_TEXTS }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as { writtenFiles?: string[] };
      if (data.writtenFiles && data.writtenFiles.length > 0) {
        showToast(`已实时生效并写入 ${data.writtenFiles.join(', ')}`);
      } else {
        showToast('已实时生效并保存到服务器数据库');
      }
    } catch {
      showToast('已在当前页面实时生效（未连接服务端，刷新后会重置）');
    }
  };

  const handleSaveCardText = async (card: CardDef) => {
    applyGameTextsPatch({
      cards: {
        [card.id]: {
          name: cardDraftName.trim() || card.name,
          description: cardDraftDesc.trim() || card.description,
        },
      },
    });
    onTextsUpdated();
    await persistGameTextsToServer();
    setEditingCardId(null);
  };

  const handleSaveAccessoryOrGlossary = async () => {
    if (!editingItemId) return;
    if (subTab === 'accessories') {
      applyGameTextsPatch({
        accessories: {
          [editingItemId]: {
            name: itemDraftName.trim(),
            description: itemDraftDesc.trim(),
            archetype: itemDraftExtra.trim(),
          },
        },
      });
    } else if (subTab === 'guns') {
      applyGameTextsPatch({
        gunRelics: {
          [editingItemId as GunRelicId]: {
            name: itemDraftName.trim(),
            badgeText: itemDraftExtra.trim(),
            description: itemDraftDesc.trim(),
          },
        },
      });
    } else {
      applyGameTextsPatch({
        glossary: {
          [editingItemId]: itemDraftDesc.trim(),
        },
      });
    }
    onTextsUpdated();
    await persistGameTextsToServer();
    setEditingItemId(null);
  };

  const handleSaveUiTexts = async () => {
    applyUiTextPatch(uiDraft);
    onTextsUpdated();
    try {
      const res = await fetch('/api/dev/texts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uiText: UI_TEXT }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as { writtenFiles?: string[] };
      if (data.writtenFiles && data.writtenFiles.length > 0) {
        showToast(`已生效并写入 ${data.writtenFiles.join(', ')}`);
      } else {
        showToast('已生效并保存到服务器数据库');
      }
    } catch {
      showToast('已在当前页面实时生效（服务端未连接）');
    }
  };

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    return CARDS.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [cardSearch]);

  const openCount = annotations.filter((a) => !a.resolved).length;

  return (
    <aside className="w-full lg:w-[390px] h-full bg-[#14100d] border-l border-stone-800 flex flex-col overflow-hidden text-stone-100">
      {/* 顶栏 */}
      <div className="px-3 py-2.5 border-b border-stone-800 bg-[#1a1511] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
            <span>实机迭代工作台</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                serverOnline
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                  : 'bg-amber-950 text-amber-300 border border-amber-700/60'
              }`}
            >
              {serverOnline
                ? canWriteSource
                  ? '直写源码'
                  : '服务端持久化'
                : '离线暂存'}
            </span>
          </div>
          <div className="text-[10px] text-stone-400 truncate mt-0.5">
            当前界面：{currentScreenLabel}
          </div>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="text-xs px-2.5 py-1 rounded bg-stone-800 border border-stone-600 text-stone-200"
          >
            收起
          </button>
        )}
      </div>

      {/* 快捷场景跳转条 */}
      <div className="px-3 py-1.5 border-b border-stone-800/80 bg-black/30 flex items-center gap-1.5 shrink-0">
        <span className="text-[10px] text-stone-500 shrink-0">快跳:</span>
        <button
          type="button"
          onClick={() => onQuickJump('title')}
          className="text-[10px] px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200"
        >
          首页
        </button>
        <button
          type="button"
          onClick={() => onQuickJump('lab_d4')}
          className="text-[10px] px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200"
        >
          研发室(D4)
        </button>
        <button
          type="button"
          onClick={() => onQuickJump('battle_demo')}
          className="text-[10px] px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200"
        >
          实战舞台
        </button>
        <button
          type="button"
          onClick={() => onQuickJump('end_demo')}
          className="text-[10px] px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200"
        >
          结算页
        </button>
      </div>

      {/* 主导航 Tab */}
      <div className="px-2 py-1.5 border-b border-stone-800 grid grid-cols-4 gap-1 shrink-0 bg-[#17120e]">
        {[
          { id: 'annotate' as const, label: `批注 (${openCount})` },
          { id: 'cards' as const, label: '子弹文案' },
          { id: 'accessories' as const, label: '饰品/词条' },
          { id: 'ui' as const, label: '界面文案' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`text-[11px] py-1.5 rounded-lg font-bold transition-colors ${
              tab === t.id
                ? 'bg-amber-500 text-stone-950'
                : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {saveToast && (
        <div className="px-3 py-1.5 bg-emerald-950/90 border-b border-emerald-700/60 text-[11px] text-emerald-200 shrink-0">
          ✓ {saveToast}
        </div>
      )}

      {/* ================= TAB 1: 实机点选批注 ================= */}
      {tab === 'annotate' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-stone-800 space-y-2 shrink-0 bg-[#18130f]">
            <button
              type="button"
              onClick={() => onTogglePickMode(!pickMode)}
              className={`w-full py-2 rounded-xl text-xs font-black transition-all border ${
                pickMode
                  ? 'bg-amber-400 text-stone-950 border-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.45)]'
                  : 'bg-amber-950/60 text-amber-200 border-amber-600/70 hover:bg-amber-900/60'
              }`}
            >
              {pickMode ? '🎯 点选模式已开启（点击左侧游戏任意位置）' : '🎯 开启点选批注（直接点实机界面）'}
            </button>

            <input
              type="text"
              value={targetLabelInput}
              onChange={(e) => setTargetLabelInput(e.target.value)}
              placeholder={`目标区域（默认：${currentScreenLabel} · 整体）`}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-[#0e0b09] border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
            />

            <div className="flex flex-wrap gap-1">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`text-[10px] px-2 py-0.5 rounded-full border ${
                    category === c
                      ? 'bg-amber-500 text-stone-950 border-amber-300 font-bold'
                      : 'bg-stone-900 text-stone-300 border-stone-700'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <textarea
              rows={2}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="输入批注反馈（自动存到服务端 SQLite 与 dev_annotations.md）..."
              className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-[#0e0b09] border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500 resize-none"
            />

            <button
              type="button"
              disabled={!noteInput.trim() || savingNote}
              onClick={() => void handleAddAnnotation()}
              className="w-full py-1.5 rounded-lg bg-emerald-500 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 text-xs font-black"
            >
              {savingNote ? '保存中...' : '保存批注'}
            </button>
          </div>

          {/* 已保存批注列表（容器内滚动） */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
            {annotations.length === 0 ? (
              <div className="text-center text-xs text-stone-500 py-8">
                还没有批注。点击上方「开启点选批注」，然后直接点左侧实机游戏的任意位置即可记录。
              </div>
            ) : (
              annotations.map((a, idx) => (
                <div
                  key={a.id}
                  className={`rounded-xl border p-2.5 text-xs space-y-1 ${
                    a.resolved
                      ? 'bg-stone-950/40 border-stone-800/70 opacity-60'
                      : 'bg-stone-900/80 border-stone-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-amber-200 leading-snug">
                      #{idx + 1} [{a.screen}] {a.targetLabel}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleResolved(a)}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-stone-800 text-stone-300"
                      >
                        {a.resolved ? '恢复' : '完成'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAnnotation(a.id)}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950 text-rose-300"
                      >
                        删
                      </button>
                    </div>
                  </div>
                  <div className="text-[10px] text-sky-300">{a.category}</div>
                  <div className={`text-stone-200 leading-relaxed ${a.resolved ? 'line-through' : ''}`}>
                    {a.note}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* 底部 Markdown 一键复制区 */}
          <div className="p-2.5 border-t border-stone-800 bg-[#120e0b] space-y-1.5 shrink-0">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-stone-400">Markdown 汇总（随时可复制发给 AI）</span>
              <button
                type="button"
                onClick={() => void handleCopyMarkdown()}
                className="text-[11px] px-2.5 py-1 rounded bg-amber-500 text-stone-950 font-black"
              >
                {copiedMd ? '✓ 已复制' : '复制 Markdown'}
              </button>
            </div>
            <textarea
              readOnly
              rows={3}
              value={markdownSummary}
              className="w-full text-[10px] font-mono px-2 py-1.5 rounded bg-black/60 border border-stone-800 text-stone-300 resize-none"
            />
          </div>
        </div>
      )}

      {/* ================= TAB 2: 子弹文案编辑器 ================= */}
      {tab === 'cards' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="p-2.5 border-b border-stone-800 space-y-1.5 shrink-0 bg-[#18130f]">
            <input
              type="text"
              value={cardSearch}
              onChange={(e) => setCardSearch(e.target.value)}
              placeholder="搜索子弹名称 / 效果关键词 / 标签..."
              className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-[#0e0b09] border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
            />
            <div className="text-[10px] text-stone-400">
              共匹配 {filteredCards.length} / {CARDS.length} 枚 · 配置文件：packages/shared/src/data/gameTexts.json
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2">
            {filteredCards.map((c) => {
              const isEditing = editingCardId === c.id;
              return (
                <div
                  key={c.id}
                  className={`rounded-xl border p-2.5 text-xs ${
                    isEditing
                      ? 'bg-amber-950/30 border-amber-500'
                      : 'bg-stone-900/70 border-stone-800'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono text-stone-400">{c.id}</span>
                        <button
                          type="button"
                          onClick={() => setEditingCardId(null)}
                          className="text-[10px] text-stone-400"
                        >
                          取消
                        </button>
                      </div>
                      <input
                        type="text"
                        value={cardDraftName}
                        onChange={(e) => setCardDraftName(e.target.value)}
                        className="w-full text-xs font-bold px-2 py-1 rounded bg-[#0e0b09] border border-stone-700 text-amber-200"
                      />
                      <textarea
                        rows={3}
                        value={cardDraftDesc}
                        onChange={(e) => setCardDraftDesc(e.target.value)}
                        className="w-full text-xs px-2 py-1.5 rounded bg-[#0e0b09] border border-stone-700 text-stone-100 resize-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveCardText(c)}
                        className="w-full py-1.5 rounded-lg bg-emerald-500 text-stone-950 font-black text-xs"
                      >
                        应用并保存
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-amber-200">
                          {c.name}{' '}
                          <span className="text-[10px] font-mono text-stone-500">{c.code}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCardId(c.id);
                            setCardDraftName(c.name);
                            setCardDraftDesc(c.description);
                          }}
                          className="text-[10px] px-2 py-0.5 rounded bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-stone-200 font-semibold"
                        >
                          编辑
                        </button>
                      </div>
                      <p className="text-[11px] text-stone-300 mt-1 mb-0 leading-relaxed">
                        {c.description}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= TAB 3: 饰品 / 新弹匣 / 标签说明编辑器 ================= */}
      {tab === 'accessories' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="px-2.5 py-2 border-b border-stone-800 grid grid-cols-3 gap-1 shrink-0 bg-[#18130f]">
            {(
              [
                ['accessories', '普通饰品'],
                ['guns', '新弹匣'],
                ['glossary', '标签说明'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setSubTab(k);
                  setEditingItemId(null);
                }}
                className={`text-[11px] py-1 rounded font-bold ${
                  subTab === k ? 'bg-amber-600 text-stone-950' : 'bg-stone-900 text-stone-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2">
            {subTab === 'accessories' &&
              ORDINARY_ACCESSORIES.map((acc) => {
                const isEditing = editingItemId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className={`rounded-xl border p-2.5 text-xs ${
                      isEditing ? 'bg-amber-950/30 border-amber-500' : 'bg-stone-900/70 border-stone-800'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={itemDraftName}
                          onChange={(e) => setItemDraftName(e.target.value)}
                          className="w-full text-xs font-bold px-2 py-1 rounded bg-[#0e0b09] border border-stone-700 text-amber-200"
                        />
                        <input
                          type="text"
                          value={itemDraftExtra}
                          onChange={(e) => setItemDraftExtra(e.target.value)}
                          placeholder="流派定位"
                          className="w-full text-[11px] px-2 py-1 rounded bg-[#0e0b09] border border-stone-700 text-stone-300"
                        />
                        <textarea
                          rows={2}
                          value={itemDraftDesc}
                          onChange={(e) => setItemDraftDesc(e.target.value)}
                          className="w-full text-xs px-2 py-1 rounded bg-[#0e0b09] border border-stone-700 text-stone-100 resize-none"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingItemId(null)}
                            className="flex-1 py-1 rounded bg-stone-800 text-stone-300 text-xs"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveAccessoryOrGlossary()}
                            className="flex-1 py-1 rounded bg-emerald-500 text-stone-950 font-black text-xs"
                          >
                            保存
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-amber-200">{acc.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItemId(acc.id);
                              setItemDraftName(acc.name);
                              setItemDraftDesc(acc.description);
                              setItemDraftExtra(acc.archetype);
                            }}
                            className="text-[10px] px-2 py-0.5 rounded bg-stone-800 text-stone-200"
                          >
                            编辑
                          </button>
                        </div>
                        <p className="text-[11px] text-stone-300 mt-1 mb-0">{acc.description}</p>
                      </div>
                    )}
                  </div>
                );
              })}

            {subTab === 'guns' &&
              GUN_RELICS.map((g) => {
                const isEditing = editingItemId === g.id;
                return (
                  <div
                    key={g.id}
                    className={`rounded-xl border p-2.5 text-xs ${
                      isEditing ? 'bg-amber-950/30 border-amber-500' : 'bg-stone-900/70 border-stone-800'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={itemDraftName}
                          onChange={(e) => setItemDraftName(e.target.value)}
                          className="w-full text-xs font-bold px-2 py-1 rounded bg-[#0e0b09] border border-stone-700 text-amber-200"
                        />
                        <textarea
                          rows={3}
                          value={itemDraftDesc}
                          onChange={(e) => setItemDraftDesc(e.target.value)}
                          className="w-full text-xs px-2 py-1 rounded bg-[#0e0b09] border border-stone-700 text-stone-100 resize-none"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingItemId(null)}
                            className="flex-1 py-1 rounded bg-stone-800 text-stone-300 text-xs"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveAccessoryOrGlossary()}
                            className="flex-1 py-1 rounded bg-emerald-500 text-stone-950 font-black text-xs"
                          >
                            保存
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-amber-200">{g.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItemId(g.id);
                              setItemDraftName(g.name);
                              setItemDraftDesc(g.description);
                              setItemDraftExtra(g.badgeText);
                            }}
                            className="text-[10px] px-2 py-0.5 rounded bg-stone-800 text-stone-200"
                          >
                            编辑
                          </button>
                        </div>
                        <p className="text-[11px] text-stone-300 mt-1 mb-0">{g.description}</p>
                      </div>
                    )}
                  </div>
                );
              })}

            {subTab === 'glossary' &&
              Object.entries(GAME_TEXTS.glossary).map(([term, desc]) => {
                const isEditing = editingItemId === term;
                return (
                  <div
                    key={term}
                    className={`rounded-xl border p-2.5 text-xs ${
                      isEditing ? 'bg-amber-950/30 border-amber-500' : 'bg-stone-900/70 border-stone-800'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-1.5">
                        <div className="font-bold text-amber-300">{term}</div>
                        <textarea
                          rows={2}
                          value={itemDraftDesc}
                          onChange={(e) => setItemDraftDesc(e.target.value)}
                          className="w-full text-xs px-2 py-1 rounded bg-[#0e0b09] border border-stone-700 text-stone-100 resize-none"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingItemId(null)}
                            className="flex-1 py-1 rounded bg-stone-800 text-stone-300 text-xs"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveAccessoryOrGlossary()}
                            className="flex-1 py-1 rounded bg-emerald-500 text-stone-950 font-black text-xs"
                          >
                            保存
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-amber-300">{term}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItemId(term);
                              setItemDraftDesc(desc);
                            }}
                            className="text-[10px] px-2 py-0.5 rounded bg-stone-800 text-stone-200"
                          >
                            编辑
                          </button>
                        </div>
                        <p className="text-[11px] text-stone-300 mt-1 mb-0">{desc}</p>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* ================= TAB 4: 界面文案编辑器 (uiText.json) ================= */}
      {tab === 'ui' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
            {Object.entries(uiDraft).map(([section, entries]) => (
              <div key={section} className="space-y-1.5">
                <div className="text-[11px] font-black text-amber-300 border-b border-stone-800 pb-1">
                  {UI_SECTION_LABELS[section] ?? section}
                </div>
                {Object.entries(entries).map(([k, v]) => (
                  <label key={`${section}.${k}`} className="block space-y-0.5">
                    <span className="text-[10px] font-mono text-stone-500">{k}</span>
                    <input
                      type="text"
                      value={v}
                      onChange={(e) => {
                        const val = e.target.value;
                        setUiDraft((prev) => ({
                          ...prev,
                          [section]: { ...prev[section], [k]: val },
                        }));
                      }}
                      className="w-full text-xs px-2 py-1 rounded bg-[#0e0b09] border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                    />
                  </label>
                ))}
              </div>
            ))}
          </div>
          <div className="p-2.5 border-t border-stone-800 bg-[#120e0b] shrink-0">
            <button
              type="button"
              onClick={() => void handleSaveUiTexts()}
              className="w-full py-2 rounded-lg bg-emerald-500 text-stone-950 font-black text-xs"
            >
              保存界面文案 (uiText.json)
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
