/**
 * The tuning panel — the whole point of §18 of the brief.
 *
 * Built by REFLECTION over the live `T` object rather than hand-authored, so a
 * new tunable appears here automatically the moment it is added to
 * `config/tuning.ts`. Nothing to maintain in two places.
 *
 * Features aimed squarely at a seven-year-old game director:
 *  - every number is a slider, and moving it is felt on the very next frame
 *  - named presets he saves himself ("Super Schnell", "Papa Modus")
 *  - a "copy" button whose JSON can be pasted into public/tuning.json and
 *    committed, which then reaches every installed app with no rebuild
 */
import { rangeFor, SECTION_LABELS, SECTION_ORDER } from '../config/ranges';
import { T } from '../config/tuning';
import {
  applyPatch,
  clearStoredOverrides,
  currentOverrides,
  deletePreset,
  loadPresets,
  savePreset,
  saveOverrides,
} from '../config/tuningRuntime';

export interface DevPanelHandle {
  /** Re-reads values that were changed elsewhere (e.g. by loading a preset). */
  refresh(): void;
  dispose(): void;
}

export function createDevPanel(parent: HTMLElement): DevPanelHandle {
  const root = document.createElement('div');
  root.id = 'dev-panel';
  root.innerHTML = '';
  parent.appendChild(root);

  injectStyles();

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'dev-toggle';
  toggle.textContent = '⚙️';

  const body = document.createElement('div');
  body.className = 'dev-body hidden';

  toggle.addEventListener('pointerup', (e) => {
    e.preventDefault();
    body.classList.toggle('hidden');
  });

  root.append(toggle, body);

  const sliders: { input: HTMLInputElement; readout: HTMLElement; get(): number }[] = [];

  /* --------------------------------------------------------------- rows --- */

  const addSection = (sectionKey: string) => {
    const section = (T as unknown as Record<string, Record<string, number>>)[sectionKey];
    if (!section || typeof section !== 'object') return;

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = SECTION_LABELS[sectionKey] ?? sectionKey;
    details.appendChild(summary);

    for (const [key, value] of Object.entries(section)) {
      if (typeof value === 'boolean') {
        details.appendChild(boolRow(section, key, value));
        continue;
      }
      if (typeof value !== 'number') continue;

      const path = `${sectionKey}.${key}`;
      const range = rangeFor(path, value);

      const row = document.createElement('label');
      row.className = 'dev-row';

      const name = document.createElement('span');
      name.className = 'dev-name';
      name.textContent = key;

      const readout = document.createElement('span');
      readout.className = 'dev-value';
      readout.textContent = format(value);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(range.min);
      input.max = String(range.max);
      input.step = String(range.step);
      input.value = String(value);

      input.addEventListener('input', () => {
        const next = Number(input.value);
        section[key] = next;
        readout.textContent = format(next);
        saveOverrides();
      });

      row.append(name, readout, input);
      details.appendChild(row);

      sliders.push({ input, readout, get: () => section[key] ?? 0 });
    }

    body.appendChild(details);
  };

  const boolRow = (
    section: Record<string, unknown>,
    key: string,
    value: boolean,
  ): HTMLElement => {
    const row = document.createElement('label');
    row.className = 'dev-row dev-bool';

    const name = document.createElement('span');
    name.className = 'dev-name';
    name.textContent = key;

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = value;
    input.addEventListener('change', () => {
      section[key] = input.checked;
      saveOverrides();
    });

    row.append(name, input);
    return row;
  };

  /* ------------------------------------------------------------ presets --- */

  const presetBar = document.createElement('div');
  presetBar.className = 'dev-presets';

  const rebuildPresets = () => {
    presetBar.replaceChildren();

    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'dev-btn';
    save.textContent = '💾 Speichern';
    save.addEventListener('pointerup', (e) => {
      e.preventDefault();
      const name = window.prompt('Name für die Einstellung?', 'Super Schnell');
      if (!name) return;
      savePreset(name);
      rebuildPresets();
    });

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'dev-btn';
    copy.textContent = '📋 Kopieren';
    copy.addEventListener('pointerup', (e) => {
      e.preventDefault();
      const json = JSON.stringify(currentOverrides(), null, 2);
      void navigator.clipboard?.writeText(json).catch(() => {
        window.prompt('In public/tuning.json einfügen:', json);
      });
      copy.textContent = '✅ Kopiert';
      window.setTimeout(() => (copy.textContent = '📋 Kopieren'), 1400);
    });

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'dev-btn';
    reset.textContent = '↺ Zurücksetzen';
    reset.addEventListener('pointerup', (e) => {
      e.preventDefault();
      clearStoredOverrides();
      window.location.reload();
    });

    presetBar.append(save, copy, reset);

    for (const [name, patch] of Object.entries(loadPresets())) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'dev-btn dev-preset';
      chip.textContent = name;
      chip.addEventListener('pointerup', (e) => {
        e.preventDefault();
        applyPatch(patch);
        saveOverrides();
        handle.refresh();
      });
      // Long-press deletes; a kid will make a lot of presets.
      chip.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (window.confirm(`„${name}“ löschen?`)) {
          deletePreset(name);
          rebuildPresets();
        }
      });
      presetBar.appendChild(chip);
    }
  };

  body.appendChild(presetBar);
  rebuildPresets();

  const seen = new Set<string>();
  for (const key of SECTION_ORDER) {
    addSection(key);
    seen.add(key);
  }
  // Anything added to the tuning object that is not in SECTION_ORDER still
  // shows up, at the bottom.
  for (const key of Object.keys(T)) {
    if (!seen.has(key)) addSection(key);
  }

  const handle: DevPanelHandle = {
    refresh() {
      for (const slider of sliders) {
        const value = slider.get();
        slider.input.value = String(value);
        slider.readout.textContent = format(value);
      }
    },
    dispose() {
      root.remove();
    },
  };

  return handle;
}

function format(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(Math.abs(value) < 1 ? 3 : 2);
}

let stylesInjected = false;

function injectStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    #dev-panel { position: fixed; z-index: 50; pointer-events: none;
      right: max(10px, env(safe-area-inset-right)); top: max(10px, env(safe-area-inset-top)); }
    #dev-panel .dev-toggle { pointer-events: auto; width: 42px; height: 42px; border: 0;
      border-radius: 999px; background: rgba(0,57,82,.9); color: #fff; font-size: 20px; }
    #dev-panel .dev-body { pointer-events: auto; margin-top: 8px; width: min(78vw, 340px);
      max-height: 74vh; overflow-y: auto; -webkit-overflow-scrolling: touch;
      background: rgba(4,18,26,.95); border-radius: 12px; padding: 10px;
      font-size: 12px; color: #dff; box-shadow: 0 8px 24px rgba(0,0,0,.5); }
    #dev-panel .dev-body.hidden { display: none; }
    #dev-panel details { margin-bottom: 6px; }
    #dev-panel summary { cursor: pointer; font-weight: 800; padding: 5px 2px;
      list-style: none; font-size: 13px; }
    #dev-panel .dev-row { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px;
      align-items: center; padding: 3px 2px; }
    #dev-panel .dev-row input[type=range] { grid-column: 1 / -1; width: 100%; height: 26px; }
    #dev-panel .dev-bool { grid-template-columns: 1fr auto; }
    #dev-panel .dev-name { opacity: .82; }
    #dev-panel .dev-value { font-variant-numeric: tabular-nums; color: #ffc21a; font-weight: 700; }
    #dev-panel .dev-presets { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 8px; }
    #dev-panel .dev-btn { pointer-events: auto; border: 0; border-radius: 8px; padding: 6px 9px;
      background: #003952; color: #fff; font-size: 11px; font-weight: 700; }
    #dev-panel .dev-preset { background: #cb0f13; }
  `;
  document.head.appendChild(style);
}
