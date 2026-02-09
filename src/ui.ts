import './types';
import { DetectedTextLayer, TextLayerType, VariationSet, CodeToUIMessage } from './types';

// ─── State ───────────────────────────────────────────────────────────────────

interface AppState {
  layers: DetectedTextLayer[];
  selectedLayerIds: Set<string>;
  variations: VariationSet[];
  openVariationIds: Set<string>;
  activeFilter: string;
  frameName: string;
  isPreviewing: boolean;
  previewVariationId: string | null;
  isGenerating: boolean;
  variationCounter: number;
}

const state: AppState = {
  layers: [],
  selectedLayerIds: new Set(),
  variations: [],
  openVariationIds: new Set(),
  activeFilter: 'all',
  frameName: '',
  isPreviewing: false,
  previewVariationId: null,
  isGenerating: false,
  variationCounter: 0,
};

// ─── DOM References ──────────────────────────────────────────────────────────

const $ = (id: string) => document.getElementById(id)!;

const emptyState = $('empty-state');
const layersSection = $('layers-section');
const layersList = $('layers-list');
const layerCount = $('layer-count');
const frameInfo = $('frame-info');
const frameName = $('frame-name');
const variationsList = $('variations-list');
const variationCount = $('variation-count');
const variationsEmpty = $('variations-empty');
const csvInput = $('csv-input') as HTMLTextAreaElement;

// Tab contents
const tabContents: Record<string, HTMLElement> = {
  layers: $('tab-layers'),
  variations: $('tab-variations'),
  csv: $('tab-csv'),
};

// ─── Tab Management ──────────────────────────────────────────────────────────

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const tabName = (tab as HTMLElement).dataset.tab!;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    Object.values(tabContents).forEach(c => c.classList.add('hidden'));
    tabContents[tabName].classList.remove('hidden');
  });
});

// ─── Type Filter Chips ───────────────────────────────────────────────────────

$('type-filters').addEventListener('click', (e) => {
  const chip = (e.target as HTMLElement).closest('.toggle-chip') as HTMLElement | null;
  if (!chip) return;

  const filter = chip.dataset.filter!;
  state.activeFilter = filter;

  document.querySelectorAll('#type-filters .toggle-chip').forEach(c =>
    c.classList.remove('active')
  );
  chip.classList.add('active');

  renderLayers();
});

// ─── Scan Button ─────────────────────────────────────────────────────────────

$('btn-scan').addEventListener('click', () => {
  parent.postMessage({ pluginMessage: { type: 'scan-selection' } }, '*');
});

$('btn-rescan').addEventListener('click', () => {
  parent.postMessage({ pluginMessage: { type: 'scan-selection' } }, '*');
});

// ─── Select All Toggle ──────────────────────────────────────────────────────

$('btn-select-all-toggle').addEventListener('click', () => {
  const visibleLayers = getFilteredLayers();
  const allSelected = visibleLayers.every(l => state.selectedLayerIds.has(l.id));

  if (allSelected) {
    visibleLayers.forEach(l => state.selectedLayerIds.delete(l.id));
  } else {
    visibleLayers.forEach(l => state.selectedLayerIds.add(l.id));
  }

  renderLayers();
  updateButtonStates();
});

// ─── Add Variation ───────────────────────────────────────────────────────────

$('btn-add-variation').addEventListener('click', () => {
  addNewVariation();
});

// ─── Preview Button ──────────────────────────────────────────────────────────

$('btn-preview').addEventListener('click', () => {
  if (state.isPreviewing) {
    // Reset preview
    parent.postMessage({ pluginMessage: { type: 'reset-preview' } }, '*');
    state.isPreviewing = false;
    state.previewVariationId = null;
    updateButtonStates();
    return;
  }

  // Preview first variation with content
  const variation = state.variations.find(v =>
    Object.values(v.textValues).some(t => t.trim() !== '')
  );
  if (variation) {
    state.isPreviewing = true;
    state.previewVariationId = variation.id;
    parent.postMessage({
      pluginMessage: { type: 'preview-variation', variation },
    }, '*');
    updateButtonStates();
  }
});

// ─── Generate Button ─────────────────────────────────────────────────────────

$('btn-generate').addEventListener('click', () => {
  if (state.isGenerating) return;

  // Filter variations that have at least one non-empty text value
  const validVariations = state.variations.filter(v =>
    Object.values(v.textValues).some(t => t.trim() !== '')
  );

  if (validVariations.length === 0) {
    showNotification('No variations with text content to generate.', 'error');
    return;
  }

  state.isGenerating = true;
  updateButtonStates();

  parent.postMessage({
    pluginMessage: { type: 'generate-variations', variations: validVariations },
  }, '*');
});

// ─── CSV Actions ─────────────────────────────────────────────────────────────

$('btn-csv-import').addEventListener('click', () => {
  const csvContent = csvInput.value.trim();
  if (!csvContent) {
    showNotification('Please enter CSV content first.', 'error');
    return;
  }
  parent.postMessage({
    pluginMessage: { type: 'import-csv', csvContent },
  }, '*');
});

$('btn-csv-export').addEventListener('click', () => {
  const selectedLayers = state.layers.filter(l => state.selectedLayerIds.has(l.id));
  const exportLayers = selectedLayers.length > 0 ? selectedLayers : state.layers;
  parent.postMessage({
    pluginMessage: { type: 'export-csv', layers: exportLayers },
  }, '*');
});

$('btn-csv-file').addEventListener('click', () => {
  ($('csv-file-input') as HTMLInputElement).click();
});

$('csv-file-input').addEventListener('change', (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    csvInput.value = reader.result as string;
    showNotification('CSV file loaded. Click "Import CSV" to process.', 'success');
  };
  reader.readAsText(file);
});

// ─── Message Handler ─────────────────────────────────────────────────────────

window.onmessage = (event: MessageEvent) => {
  const msg = event.data.pluginMessage as CodeToUIMessage;
  if (!msg) return;

  switch (msg.type) {
    case 'scan-result':
      handleScanResult(msg.layers, msg.frameName);
      break;

    case 'scan-error':
      showNotification(msg.message, 'error');
      break;

    case 'generation-complete':
      state.isGenerating = false;
      updateButtonStates();
      showNotification(`Successfully generated ${msg.count} variation${msg.count !== 1 ? 's' : ''}!`, 'success');
      break;

    case 'generation-error':
      state.isGenerating = false;
      updateButtonStates();
      showNotification(msg.message, 'error');
      break;

    case 'preview-applied':
      showNotification('Preview applied to source frame.', 'success');
      break;

    case 'preview-reset':
      state.isPreviewing = false;
      state.previewVariationId = null;
      updateButtonStates();
      showNotification('Preview reset to original.', 'success');
      break;

    case 'csv-parsed':
      handleCSVParsed(msg.variations);
      break;

    case 'csv-export':
      csvInput.value = msg.csvContent;
      // Switch to CSV tab
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelector('[data-tab="csv"]')!.classList.add('active');
      Object.values(tabContents).forEach(c => c.classList.add('hidden'));
      tabContents.csv.classList.remove('hidden');
      showNotification('CSV template generated.', 'success');
      break;
  }
};

// ─── Handlers ────────────────────────────────────────────────────────────────

function handleScanResult(layers: DetectedTextLayer[], name: string): void {
  state.layers = layers;
  state.frameName = name;
  state.selectedLayerIds = new Set(layers.map(l => l.id));

  // Show UI
  emptyState.classList.add('hidden');
  layersSection.classList.remove('hidden');
  frameInfo.classList.remove('hidden');
  frameName.textContent = name;

  renderLayers();
  updateButtonStates();

  // If there are existing variations, update their fields
  if (state.variations.length > 0) {
    renderVariations();
  }
}

function handleCSVParsed(variations: VariationSet[]): void {
  if (variations.length === 0) {
    showNotification('No valid variations found in CSV.', 'error');
    return;
  }

  state.variations = variations;
  state.openVariationIds = new Set([variations[0].id]);
  state.variationCounter = variations.length;

  renderVariations();
  updateButtonStates();

  // Switch to variations tab
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelector('[data-tab="variations"]')!.classList.add('active');
  Object.values(tabContents).forEach(c => c.classList.add('hidden'));
  tabContents.variations.classList.remove('hidden');

  showNotification(`Imported ${variations.length} variation${variations.length !== 1 ? 's' : ''} from CSV.`, 'success');
}

// ─── Rendering ───────────────────────────────────────────────────────────────

function getFilteredLayers(): DetectedTextLayer[] {
  if (state.activeFilter === 'all') return state.layers;
  return state.layers.filter(l => l.type === state.activeFilter);
}

function getConfidenceClass(confidence: number): string {
  if (confidence >= 0.8) return 'confidence-high';
  if (confidence >= 0.6) return 'confidence-medium';
  return 'confidence-low';
}

function getTypeLabel(type: TextLayerType): string {
  const labels: Record<TextLayerType, string> = {
    headline: 'Headline',
    subheadline: 'Subheadline',
    cta: 'CTA',
    body: 'Body',
    caption: 'Caption',
    other: 'Other',
  };
  return labels[type];
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.substring(0, maxLen) + '...';
}

function renderLayers(): void {
  const filtered = getFilteredLayers();
  layerCount.textContent = `(${filtered.length} of ${state.layers.length})`;

  const allSelected = filtered.length > 0 && filtered.every(l => state.selectedLayerIds.has(l.id));
  ($('btn-select-all-toggle') as HTMLButtonElement).textContent = allSelected ? 'Deselect All' : 'Select All';

  layersList.innerHTML = filtered.map(layer => `
    <div class="layer-card" data-layer-id="${layer.id}">
      <div class="layer-header">
        <div class="layer-checkbox">
          <input type="checkbox" ${state.selectedLayerIds.has(layer.id) ? 'checked' : ''}
                 data-action="toggle-layer" data-layer-id="${layer.id}">
        </div>
        <span class="layer-name" title="${escapeHtml(layer.name)}">${escapeHtml(layer.name)}</span>
        <span class="confidence-dot ${getConfidenceClass(layer.confidence)}"
              title="Detection confidence: ${Math.round(layer.confidence * 100)}%"></span>
        <span class="tag tag-${layer.type}">${getTypeLabel(layer.type)}</span>
        <select class="layer-type-select" data-action="change-type" data-layer-id="${layer.id}">
          ${(['headline', 'subheadline', 'cta', 'body', 'caption', 'other'] as TextLayerType[]).map(t =>
            `<option value="${t}" ${t === layer.type ? 'selected' : ''}>${getTypeLabel(t)}</option>`
          ).join('')}
        </select>
      </div>
      <div class="layer-meta">${layer.fontSize}px · ${layer.fontStyle}</div>
      <div class="layer-current-text">${escapeHtml(truncateText(layer.currentText, 80))}</div>
    </div>
  `).join('');

  // Attach event listeners
  layersList.querySelectorAll('[data-action="toggle-layer"]').forEach(el => {
    el.addEventListener('change', (e) => {
      const id = (e.target as HTMLElement).dataset.layerId!;
      const checked = (e.target as HTMLInputElement).checked;
      if (checked) {
        state.selectedLayerIds.add(id);
      } else {
        state.selectedLayerIds.delete(id);
      }
      updateButtonStates();
      renderLayers();
    });
  });

  layersList.querySelectorAll('[data-action="change-type"]').forEach(el => {
    el.addEventListener('change', (e) => {
      const id = (e.target as HTMLElement).dataset.layerId!;
      const newType = (e.target as HTMLSelectElement).value as TextLayerType;
      const layer = state.layers.find(l => l.id === id);
      if (layer) {
        layer.type = newType;
        layer.userLabel = getTypeLabel(newType);
        layer.confidence = 1.0;
        renderLayers();
      }
    });
  });
}

function renderVariations(): void {
  const selectedLayers = state.layers.filter(l => state.selectedLayerIds.has(l.id));

  if (state.variations.length === 0) {
    variationsEmpty.classList.remove('hidden');
    variationsList.innerHTML = '';
    variationCount.textContent = '(0)';
    return;
  }

  variationsEmpty.classList.add('hidden');
  variationCount.textContent = `(${state.variations.length})`;

  variationsList.innerHTML = state.variations.map(variation => {
    const isOpen = state.openVariationIds.has(variation.id);
    return `
      <div class="variation-row" data-variation-id="${variation.id}">
        <div class="variation-header" data-action="toggle-variation" data-variation-id="${variation.id}">
          <span class="variation-chevron ${isOpen ? 'open' : ''}">&#9654;</span>
          <input class="variation-name-input"
                 data-action="rename-variation"
                 data-variation-id="${variation.id}"
                 value="${escapeHtml(variation.name)}"
                 onclick="event.stopPropagation()">
          <div class="variation-actions">
            <button class="btn-icon" data-action="duplicate-variation"
                    data-variation-id="${variation.id}" title="Duplicate">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <rect x="4" y="4" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.2" fill="none"/>
                <path d="M10 4V2.5C10 1.67 9.33 1 8.5 1H2.5C1.67 1 1 1.67 1 2.5V8.5C1 9.33 1.67 10 2.5 10H4" stroke="currentColor" stroke-width="1.2" fill="none"/>
              </svg>
            </button>
            <button class="btn-icon" data-action="preview-variation"
                    data-variation-id="${variation.id}" title="Preview this variation">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="5.5" stroke="currentColor" stroke-width="1.2" fill="none"/>
                <circle cx="7" cy="7" r="2" fill="currentColor"/>
              </svg>
            </button>
            <button class="btn-icon" data-action="delete-variation"
                    data-variation-id="${variation.id}" title="Delete">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <line x1="3" y1="3" x2="11" y2="11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                <line x1="11" y1="3" x2="3" y2="11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="variation-body ${isOpen ? 'open' : ''}">
          ${selectedLayers.map(layer => `
            <div class="variation-field">
              <label>
                <span class="tag tag-${layer.type}" style="font-size:9px">${getTypeLabel(layer.type)}</span>
                ${escapeHtml(layer.name)}
              </label>
              <textarea
                data-action="edit-variation-text"
                data-variation-id="${variation.id}"
                data-layer-id="${layer.id}"
                placeholder="${escapeHtml(truncateText(layer.currentText, 50))}"
                rows="1"
              >${escapeHtml(variation.textValues[layer.id] || '')}</textarea>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');

  attachVariationListeners();
}

function attachVariationListeners(): void {
  // Toggle open/close
  variationsList.querySelectorAll('[data-action="toggle-variation"]').forEach(el => {
    el.addEventListener('click', (e) => {
      // Don't toggle when clicking the name input
      if ((e.target as HTMLElement).closest('[data-action="rename-variation"]')) return;
      if ((e.target as HTMLElement).closest('.variation-actions')) return;

      const id = (el as HTMLElement).dataset.variationId!;
      if (state.openVariationIds.has(id)) {
        state.openVariationIds.delete(id);
      } else {
        state.openVariationIds.add(id);
      }
      renderVariations();
    });
  });

  // Rename
  variationsList.querySelectorAll('[data-action="rename-variation"]').forEach(el => {
    el.addEventListener('input', (e) => {
      const id = (e.target as HTMLElement).dataset.variationId!;
      const variation = state.variations.find(v => v.id === id);
      if (variation) {
        variation.name = (e.target as HTMLInputElement).value;
      }
    });
  });

  // Edit text
  variationsList.querySelectorAll('[data-action="edit-variation-text"]').forEach(el => {
    el.addEventListener('input', (e) => {
      const varId = (e.target as HTMLElement).dataset.variationId!;
      const layerId = (e.target as HTMLElement).dataset.layerId!;
      const variation = state.variations.find(v => v.id === varId);
      if (variation) {
        variation.textValues[layerId] = (e.target as HTMLTextAreaElement).value;
      }
      updateButtonStates();

      // Auto-resize textarea
      const textarea = e.target as HTMLTextAreaElement;
      textarea.style.height = 'auto';
      textarea.style.height = textarea.scrollHeight + 'px';
    });
  });

  // Duplicate
  variationsList.querySelectorAll('[data-action="duplicate-variation"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = (el as HTMLElement).dataset.variationId!;
      const source = state.variations.find(v => v.id === id);
      if (source) {
        state.variationCounter++;
        const newVar: VariationSet = {
          id: `var-${Date.now()}-${state.variationCounter}`,
          name: `${source.name} (copy)`,
          textValues: { ...source.textValues },
        };
        const index = state.variations.indexOf(source);
        state.variations.splice(index + 1, 0, newVar);
        state.openVariationIds.add(newVar.id);
        renderVariations();
        updateButtonStates();
      }
    });
  });

  // Preview single variation
  variationsList.querySelectorAll('[data-action="preview-variation"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = (el as HTMLElement).dataset.variationId!;
      const variation = state.variations.find(v => v.id === id);
      if (variation) {
        state.isPreviewing = true;
        state.previewVariationId = variation.id;
        parent.postMessage({
          pluginMessage: { type: 'preview-variation', variation },
        }, '*');
        updateButtonStates();
      }
    });
  });

  // Delete
  variationsList.querySelectorAll('[data-action="delete-variation"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = (el as HTMLElement).dataset.variationId!;
      state.variations = state.variations.filter(v => v.id !== id);
      state.openVariationIds.delete(id);
      renderVariations();
      updateButtonStates();
    });
  });
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function addNewVariation(): void {
  state.variationCounter++;
  const selectedLayers = state.layers.filter(l => state.selectedLayerIds.has(l.id));

  const textValues: Record<string, string> = {};
  for (const layer of selectedLayers) {
    textValues[layer.id] = '';
  }

  const variation: VariationSet = {
    id: `var-${Date.now()}-${state.variationCounter}`,
    name: `Variation ${state.variationCounter}`,
    textValues,
  };

  state.variations.push(variation);
  state.openVariationIds.add(variation.id);

  renderVariations();
  updateButtonStates();

  // Switch to variations tab
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelector('[data-tab="variations"]')!.classList.add('active');
  Object.values(tabContents).forEach(c => c.classList.add('hidden'));
  tabContents.variations.classList.remove('hidden');
}

function updateButtonStates(): void {
  const hasVariations = state.variations.some(v =>
    Object.values(v.textValues).some(t => t.trim() !== '')
  );

  const previewBtn = $('btn-preview') as HTMLButtonElement;
  const generateBtn = $('btn-generate') as HTMLButtonElement;

  previewBtn.disabled = !hasVariations && !state.isPreviewing;
  generateBtn.disabled = !hasVariations || state.isGenerating;

  if (state.isPreviewing) {
    previewBtn.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M2 2l8 8M10 2L2 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
      Reset Preview
    `;
  } else {
    previewBtn.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <circle cx="6" cy="6" r="5" stroke="currentColor" stroke-width="1.5" fill="none"/>
        <circle cx="6" cy="6" r="2" fill="currentColor"/>
      </svg>
      Preview
    `;
  }

  if (state.isGenerating) {
    generateBtn.innerHTML = `<span class="spinner"></span> Generating...`;
  } else {
    const count = state.variations.filter(v =>
      Object.values(v.textValues).some(t => t.trim() !== '')
    ).length;
    generateBtn.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <rect x="1" y="1" width="4" height="4" rx="1" stroke="currentColor" stroke-width="1.2" fill="none"/>
        <rect x="7" y="1" width="4" height="4" rx="1" stroke="currentColor" stroke-width="1.2" fill="none"/>
        <rect x="1" y="7" width="4" height="4" rx="1" stroke="currentColor" stroke-width="1.2" fill="none"/>
        <rect x="7" y="7" width="4" height="4" rx="1" stroke="currentColor" stroke-width="1.2" fill="none"/>
      </svg>
      Generate All${count > 0 ? ` (${count})` : ''}
    `;
  }
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function showNotification(message: string, type: 'success' | 'error'): void {
  // Remove existing notifications
  document.querySelectorAll('.notification').forEach(n => n.remove());

  const el = document.createElement('div');
  el.className = `notification notification-${type}`;
  el.textContent = message;
  document.body.appendChild(el);

  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.3s';
    setTimeout(() => el.remove(), 300);
  }, 3000);
}

// ─── Dark mode detection ─────────────────────────────────────────────────────

function detectTheme(): void {
  const isDark = document.documentElement.dataset.figmaTheme === 'dark' ||
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (isDark) {
    document.body.classList.add('figma-dark');
  }
}

detectTheme();

// Observe for Figma theme changes
const themeObserver = new MutationObserver(() => detectTheme());
themeObserver.observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-figma-theme'],
});
