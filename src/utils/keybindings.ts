import { useEffect, useState } from 'react';

export type KeybindingAction =
  | 'panUp'
  | 'panDown'
  | 'panLeft'
  | 'panRight'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset'
  | 'togglePause'
  | 'speedDown'
  | 'speedUp'
  | 'elevUp'
  | 'elevDown'
  | 'elevAll'
  | 'quickSave'
  | 'drawerBuild'
  | 'drawerRoutes'
  | 'drawerDepots'
  | 'drawerMap'
  | 'drawerGovernance'
  | 'rotateCW'
  | 'rotateCCW'
  | 'undoAction'
  | 'confirmAction'
  | 'cancelAction';

export type KeybindingMap = Record<KeybindingAction, string>;

export interface KeybindingMeta {
  action: KeybindingAction;
  label: string;
  category: 'Navigation' | 'Simulation' | 'Panels & Save' | 'Building';
  builtInNote?: string;
}

export const KEYBINDING_META: KeybindingMeta[] = [
  { action: 'panUp', label: 'Pan North', category: 'Navigation', builtInNote: 'Also ↑ / Num 8' },
  { action: 'panDown', label: 'Pan South', category: 'Navigation', builtInNote: 'Also ↓ / Num 2' },
  { action: 'panLeft', label: 'Pan West', category: 'Navigation', builtInNote: 'Also ← / Num 4' },
  { action: 'panRight', label: 'Pan East', category: 'Navigation', builtInNote: 'Also → / Num 6' },
  { action: 'zoomIn', label: 'Zoom In', category: 'Navigation', builtInNote: 'Also + / Wheel' },
  { action: 'zoomOut', label: 'Zoom Out', category: 'Navigation', builtInNote: 'Also − / Wheel' },
  { action: 'zoomReset', label: 'Reset Zoom', category: 'Navigation' },
  { action: 'togglePause', label: 'Pause / Resume', category: 'Simulation' },
  { action: 'speedDown', label: 'Slower Speed (0.125×–6×)', category: 'Simulation' },
  { action: 'speedUp', label: 'Faster Speed (0.125×–6×)', category: 'Simulation' },
  { action: 'elevUp', label: 'Elevation Level Up', category: 'Simulation', builtInNote: 'Also Num 9' },
  { action: 'elevDown', label: 'Elevation Level Down', category: 'Simulation', builtInNote: 'Also Num 3' },
  { action: 'elevAll', label: 'Show All Elevations', category: 'Simulation' },
  { action: 'quickSave', label: 'Quick Save (Default Slot)', category: 'Panels & Save' },
  { action: 'drawerBuild', label: 'Build Network Drawer', category: 'Panels & Save' },
  { action: 'drawerRoutes', label: 'Routes Drawer', category: 'Panels & Save' },
  { action: 'drawerDepots', label: 'Depots & Fleet Drawer', category: 'Panels & Save' },
  { action: 'drawerMap', label: 'System Map Drawer', category: 'Panels & Save' },
  { action: 'drawerGovernance', label: 'Policies & Settings Modal', category: 'Panels & Save' },
  { action: 'rotateCW', label: 'Rotate CW', category: 'Building', builtInNote: 'Also Right-Click' },
  { action: 'rotateCCW', label: 'Rotate CCW', category: 'Building', builtInNote: 'Also Shift + Right-Click' },
  { action: 'undoAction', label: 'Undo Waypoint / Tile', category: 'Building', builtInNote: 'Also Ctrl + Z' },
  { action: 'confirmAction', label: 'Confirm Placement', category: 'Building', builtInNote: 'Also Double-Click' },
  { action: 'cancelAction', label: 'Cancel Tool / Close Modal', category: 'Building' },
];

export const DEFAULT_KEYBINDINGS: KeybindingMap = {
  panUp: 'KeyW',
  panDown: 'KeyS',
  panLeft: 'KeyA',
  panRight: 'KeyD',
  zoomIn: 'KeyQ',
  zoomOut: 'KeyZ',
  zoomReset: 'Digit0',
  togglePause: 'Space',
  speedDown: 'BracketLeft',
  speedUp: 'BracketRight',
  elevUp: 'PageUp',
  elevDown: 'PageDown',
  elevAll: 'KeyV',
  quickSave: 'Ctrl+KeyS',
  drawerBuild: 'KeyB',
  drawerRoutes: 'KeyL',
  drawerDepots: 'KeyY',
  drawerMap: 'KeyM',
  drawerGovernance: 'KeyG',
  rotateCW: 'KeyR',
  rotateCCW: 'Shift+KeyR',
  undoAction: 'Backspace',
  confirmAction: 'Enter',
  cancelAction: 'Escape',
};

const STORAGE_KEY = 'mc_keybindings_v1';
const KB_DETECTED_KEY = 'mc_keyboard_detected_v1';
const KEYBINDINGS_CHANGE_EVENT = 'mc-keybindings-change';
const KEYBOARD_DETECT_EVENT = 'mc-keyboard-detected';

export function loadKeybindings(): KeybindingMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_KEYBINDINGS };
    const parsed = JSON.parse(raw) as Partial<Record<KeybindingAction, unknown>>;
    const merged: KeybindingMap = { ...DEFAULT_KEYBINDINGS };
    for (const key of Object.keys(DEFAULT_KEYBINDINGS) as KeybindingAction[]) {
      const val = parsed[key];
      if (typeof val === 'string' && val.length > 0) {
        merged[key] = val;
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_KEYBINDINGS };
  }
}

export function saveKeybindings(next: KeybindingMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(KEYBINDINGS_CHANGE_EVENT));
  } catch {
    // Ignore storage failures in private browsing
  }
}

export function resetKeybindings(): KeybindingMap {
  const fresh = { ...DEFAULT_KEYBINDINGS };
  saveKeybindings(fresh);
  return fresh;
}

const MODIFIER_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'CapsLock',
]);

export function keyboardEventToBinding(e: KeyboardEvent): string | null {
  if (!e.code || MODIFIER_CODES.has(e.code)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(e.code);
  return parts.join('+');
}

export function parseBinding(binding: string): {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  code: string;
} {
  const parts = binding.split('+');
  const code = parts[parts.length - 1] || '';
  return {
    ctrl: parts.includes('Ctrl'),
    alt: parts.includes('Alt'),
    shift: parts.includes('Shift'),
    code,
  };
}

export function eventMatchesBinding(
  e: KeyboardEvent,
  binding: string,
  opts?: { allowShift?: boolean }
): boolean {
  const parsed = parseBinding(binding);
  if (!parsed.code) return false;
  const codeMatches =
    e.code === parsed.code ||
    (parsed.code === 'PageUp' && (e.code === 'Numpad9' || e.key === 'PageUp')) ||
    (parsed.code === 'PageDown' && (e.code === 'Numpad3' || e.key === 'PageDown'));
  if (!codeMatches) return false;
  if ((e.ctrlKey || e.metaKey) !== parsed.ctrl) return false;
  if (e.altKey !== parsed.alt) return false;
  if (!opts?.allowShift && e.shiftKey !== parsed.shift) return false;
  return true;
}

const CODE_LABELS: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Num Enter',
  Backspace: 'Backspace',
  Escape: 'Esc',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Minus: '−',
  Equal: '+',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num −',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Home: 'Home',
  End: 'End',
  Tab: 'Tab',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

export function formatBindingLabel(binding: string): string {
  const parsed = parseBinding(binding);
  const parts: string[] = [];
  if (parsed.ctrl) parts.push('Ctrl');
  if (parsed.alt) parts.push('Alt');
  if (parsed.shift) parts.push('Shift');

  let keyLabel = CODE_LABELS[parsed.code] || parsed.code;
  if (parsed.code.startsWith('Key')) keyLabel = parsed.code.slice(3);
  else if (parsed.code.startsWith('Digit')) keyLabel = parsed.code.slice(5);
  else if (parsed.code.startsWith('Numpad')) keyLabel = `Num ${parsed.code.slice(6)}`;

  parts.push(keyLabel);
  return parts.join(' + ');
}

export function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

export function detectHasFinePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(any-pointer: fine) and (any-hover: hover)').matches;
}

export function getHasKeyboardOrDesktopControls(): boolean {
  if (detectHasFinePointer()) return true;
  try {
    return localStorage.getItem(KB_DETECTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markKeyboardDetected(): void {
  try {
    if (localStorage.getItem(KB_DETECTED_KEY) === '1') return;
    localStorage.setItem(KB_DETECTED_KEY, '1');
    window.dispatchEvent(new CustomEvent(KEYBOARD_DETECT_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function useKeybindings(): {
  bindings: KeybindingMap;
  updateBinding: (action: KeybindingAction, nextCombo: string) => void;
  resetAllBindings: () => void;
} {
  const [bindings, setBindings] = useState<KeybindingMap>(loadKeybindings);

  useEffect(() => {
    const sync = () => setBindings(loadKeybindings());
    window.addEventListener(KEYBINDINGS_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(KEYBINDINGS_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const updateBinding = (action: KeybindingAction, nextCombo: string) => {
    const cur = loadKeybindings();
    const prevCombo = cur[action];
    const next: KeybindingMap = { ...cur, [action]: nextCombo };
    // Prevent conflicting duplicate bindings by swapping if another action used nextCombo
    for (const other of Object.keys(next) as KeybindingAction[]) {
      if (other !== action && next[other] === nextCombo) {
        next[other] = prevCombo;
      }
    }
    saveKeybindings(next);
    setBindings(next);
  };

  const resetAllBindings = () => {
    setBindings(resetKeybindings());
  };

  return { bindings, updateBinding, resetAllBindings };
}

export function useHasDesktopOrKeyboardControls(): boolean {
  const [visible, setVisible] = useState<boolean>(getHasKeyboardOrDesktopControls);

  useEffect(() => {
    const check = () => setVisible(getHasKeyboardOrDesktopControls());
    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(any-pointer: fine) and (any-hover: hover)')
        : null;
    mq?.addEventListener?.('change', check);
    window.addEventListener(KEYBOARD_DETECT_EVENT, check);
    return () => {
      mq?.removeEventListener?.('change', check);
      window.removeEventListener(KEYBOARD_DETECT_EVENT, check);
    };
  }, []);

  return visible;
}
