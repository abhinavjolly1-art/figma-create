import { VariationSet } from './types';

/**
 * Load fonts used by a text node so we can modify its text.
 */
async function loadFontsForNode(node: TextNode): Promise<void> {
  const fontName = node.fontName;
  if (fontName === figma.mixed) {
    // Load all fonts used in the text range
    const len = node.characters.length;
    const fontsToLoad = new Set<string>();
    for (let i = 0; i < len; i++) {
      const rangeFont = node.getRangeFontName(i, i + 1);
      if (rangeFont !== figma.mixed) {
        const key = `${rangeFont.family}::${rangeFont.style}`;
        if (!fontsToLoad.has(key)) {
          fontsToLoad.add(key);
          await figma.loadFontAsync(rangeFont);
        }
      }
    }
  } else {
    await figma.loadFontAsync(fontName);
  }
}

/**
 * Apply a single variation's text values to an existing frame (in place).
 */
export async function applyVariationToFrame(
  frame: SceneNode,
  variation: VariationSet
): Promise<void> {
  for (const [layerId, newText] of Object.entries(variation.textValues)) {
    const node = figma.getNodeById(layerId);
    if (node && node.type === 'TEXT') {
      await loadFontsForNode(node);
      node.characters = newText;
    }
  }
}

/**
 * Find a text node by ID within a cloned frame by matching the original node's
 * name and position in the tree, since cloned nodes get new IDs.
 */
function findCorrespondingTextNode(
  originalRoot: SceneNode,
  clonedRoot: SceneNode,
  targetId: string
): TextNode | null {
  // Build a path from the original root to the target node
  const path: number[] = [];
  let current = figma.getNodeById(targetId);
  if (!current) return null;

  while (current && current.id !== originalRoot.id) {
    const parentNode: BaseNode | null = current.parent;
    if (!parentNode || !('children' in parentNode)) return null;
    const index = (parentNode as FrameNode).children.indexOf(current as SceneNode);
    if (index === -1) return null;
    path.unshift(index);
    current = parentNode;
  }

  if (!current) return null;

  // Follow the same path in the cloned tree
  let clonedNode: SceneNode = clonedRoot;
  for (const index of path) {
    if (!('children' in clonedNode)) return null;
    const children = (clonedNode as FrameNode).children;
    if (index >= children.length) return null;
    clonedNode = children[index];
  }

  return clonedNode.type === 'TEXT' ? clonedNode : null;
}

/**
 * Generate variation frames by cloning the original and applying text changes.
 * Returns the number of variations successfully created.
 */
export async function generateVariations(
  sourceFrame: FrameNode | ComponentNode | InstanceNode,
  variations: VariationSet[]
): Promise<number> {
  let created = 0;
  const spacing = 40;

  for (let i = 0; i < variations.length; i++) {
    const variation = variations[i];

    // Clone the source frame
    const clone = sourceFrame.clone();

    // Position the clone next to the original (or previous clone)
    clone.x = sourceFrame.x + (sourceFrame.width + spacing) * (i + 1);
    clone.y = sourceFrame.y;

    // Name the clone
    clone.name = `${sourceFrame.name} — ${variation.name}`;

    // Apply text changes
    for (const [layerId, newText] of Object.entries(variation.textValues)) {
      if (!newText || newText === '') continue;

      const correspondingNode = findCorrespondingTextNode(sourceFrame, clone, layerId);
      if (correspondingNode) {
        await loadFontsForNode(correspondingNode);
        correspondingNode.characters = newText;
      }
    }

    created++;
  }

  return created;
}

/**
 * Parse a CSV string into VariationSets.
 * Expected format:
 *   First row: header with layer IDs or layer names
 *   Subsequent rows: text values for each variation
 *   First column: variation name (optional, auto-generated if empty)
 */
export function parseCSV(
  csvContent: string,
  layerIdMap: Record<string, string>
): VariationSet[] {
  const lines = csvContent
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0);

  if (lines.length < 2) return [];

  const headers = parseCSVLine(lines[0]);
  const variations: VariationSet[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    const textValues: Record<string, string> = {};
    const name = values[0] || `Variation ${i}`;

    for (let j = 1; j < headers.length; j++) {
      const header = headers[j].trim();
      // Header can be a layer ID directly or a layer name that we map
      const layerId = layerIdMap[header] || header;
      if (values[j] !== undefined) {
        textValues[layerId] = values[j];
      }
    }

    variations.push({
      id: `csv-${i}`,
      name,
      textValues,
    });
  }

  return variations;
}

/**
 * Generate CSV content from the current layer setup.
 */
export function generateCSVTemplate(
  layers: { id: string; name: string; currentText: string }[]
): string {
  const headers = ['Variation Name', ...layers.map(l => l.name)];
  const row1 = ['Original', ...layers.map(l => escapeCSV(l.currentText))];
  const row2 = ['Variation 1', ...layers.map(() => '')];

  return [
    headers.map(h => escapeCSV(h)).join(','),
    row1.join(','),
    row2.join(','),
  ].join('\n');
}

function escapeCSV(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        result.push(current);
        current = '';
      } else {
        current += char;
      }
    }
  }
  result.push(current);
  return result;
}
