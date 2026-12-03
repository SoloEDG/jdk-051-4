import type { Expedition, OutletId } from './types';
import { STORAGE_KEY } from './types';

function normalize(raw: Expedition): Expedition {
  const states = (raw.outletStates ?? {}) as Partial<Record<OutletId, { narrowed: boolean }>>;
  return {
    ...raw,
    soundings: raw.soundings ?? [],
    lintelDecision: raw.lintelDecision ?? null,
    activeSounding: raw.activeSounding ?? null,
    outletStates: {
      east: { narrowed: states.east?.narrowed ?? false },
      west: { narrowed: states.west?.narrowed ?? false },
    },
  };
}

export function readExpedition(): Expedition | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Expedition;
    if (parsed.version !== 1 || !Array.isArray(parsed.cells)) return null;
    return normalize(parsed);
  } catch {
    return null;
  }
}

export function writeExpedition(doc: Expedition): string {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    return '';
  } catch {
    return '本地存储写不下，现场仍可继续，刷新可能丢失。';
  }
}

export function clearExpedition(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function pushLog(doc: Expedition, line: string): Expedition {
  return { ...doc, log: [line, ...doc.log].slice(0, 24) };
}
