import { DetectedTextLayer, TextLayerType } from './types';

/** Keywords that indicate a CTA button */
const CTA_KEYWORDS = [
  'buy', 'shop', 'get', 'start', 'try', 'sign', 'subscribe', 'download',
  'learn more', 'click', 'order', 'join', 'register', 'book', 'apply',
  'explore', 'discover', 'view', 'see', 'find', 'contact', 'call',
  'request', 'submit', 'add to cart', 'checkout', 'enroll', 'claim',
];

/** Keywords in layer names that hint at layer purpose */
const LAYER_NAME_HINTS: Record<string, TextLayerType> = {
  'headline': 'headline',
  'heading': 'headline',
  'title': 'headline',
  'hero': 'headline',
  'h1': 'headline',
  'h2': 'subheadline',
  'h3': 'subheadline',
  'subheadline': 'subheadline',
  'subheading': 'subheadline',
  'subtitle': 'subheadline',
  'sub-title': 'subheadline',
  'tagline': 'subheadline',
  'cta': 'cta',
  'button': 'cta',
  'btn': 'cta',
  'action': 'cta',
  'body': 'body',
  'paragraph': 'body',
  'description': 'body',
  'desc': 'body',
  'content': 'body',
  'caption': 'caption',
  'label': 'caption',
  'footnote': 'caption',
  'note': 'caption',
  'small': 'caption',
};

/**
 * Resolves the font size from a TextNode, handling mixed sizes.
 * Returns the most common font size if mixed.
 */
function resolveFontSize(node: TextNode): number {
  const fontSize = node.fontSize;
  if (typeof fontSize === 'number') {
    return fontSize;
  }
  // Mixed font sizes — get the size of the first character
  if (node.characters.length > 0) {
    const firstCharSize = node.getRangeFontSize(0, 1);
    if (typeof firstCharSize === 'number') {
      return firstCharSize;
    }
  }
  return 16; // fallback default
}

/**
 * Resolves font weight/style string from a TextNode.
 */
function resolveFontStyle(node: TextNode): string {
  const fontName = node.fontName;
  if (fontName !== figma.mixed) {
    return fontName.style;
  }
  if (node.characters.length > 0) {
    const firstCharFont = node.getRangeFontName(0, 1);
    if (firstCharFont !== figma.mixed) {
      return firstCharFont.style;
    }
  }
  return 'Regular';
}

/**
 * Check if a text node is likely inside a button/CTA container.
 */
function isInsideButton(node: TextNode): boolean {
  let parent = node.parent;
  while (parent && parent.type !== 'PAGE' && parent.type !== 'DOCUMENT') {
    const name = parent.name.toLowerCase();
    if (name.includes('button') || name.includes('btn') || name.includes('cta')) {
      return true;
    }
    // Check if parent is an auto-layout with specific padding (button-like)
    if ('layoutMode' in parent && parent.layoutMode !== 'NONE') {
      const frame = parent as FrameNode;
      if (
        frame.paddingLeft > 8 &&
        frame.paddingRight > 8 &&
        frame.cornerRadius !== figma.mixed &&
        typeof frame.cornerRadius === 'number' &&
        frame.cornerRadius > 0 &&
        frame.fills !== figma.mixed &&
        Array.isArray(frame.fills) &&
        frame.fills.length > 0
      ) {
        // Small auto-layout with padding, rounded corners, and a fill — likely a button
        const childTextNodes = (parent as FrameNode).findAll(n => n.type === 'TEXT');
        if (childTextNodes.length <= 2) {
          return true;
        }
      }
    }
    parent = parent.parent;
  }
  return false;
}

/**
 * Classify a text layer based on its visual properties and context.
 */
function classifyTextLayer(
  node: TextNode,
  fontSize: number,
  fontStyle: string,
  allFontSizes: number[]
): { type: TextLayerType; confidence: number } {
  const text = node.characters.trim().toLowerCase();
  const name = node.name.toLowerCase();

  // Sort font sizes descending to find relative position
  const sortedSizes = [...new Set(allFontSizes)].sort((a, b) => b - a);
  const sizeRank = sortedSizes.indexOf(fontSize);

  // --- Check layer name hints first (high confidence) ---
  for (const [hint, layerType] of Object.entries(LAYER_NAME_HINTS)) {
    if (name.includes(hint)) {
      return { type: layerType, confidence: 0.9 };
    }
  }

  // --- CTA detection ---
  if (isInsideButton(node)) {
    return { type: 'cta', confidence: 0.95 };
  }

  const isCTAText = CTA_KEYWORDS.some(keyword => text.includes(keyword));
  const isShortText = node.characters.trim().length <= 30;
  if (isCTAText && isShortText) {
    return { type: 'cta', confidence: 0.8 };
  }

  // --- Size-based classification ---
  const isBold = fontStyle.toLowerCase().includes('bold') ||
    fontStyle.toLowerCase().includes('black') ||
    fontStyle.toLowerCase().includes('heavy') ||
    fontStyle.toLowerCase().includes('semibold');

  // Headline: largest font size, typically bold
  if (sizeRank === 0 && sortedSizes.length > 1) {
    return { type: 'headline', confidence: isBold ? 0.9 : 0.75 };
  }

  // Large bold text is likely a headline
  if (fontSize >= 28 && isBold) {
    return { type: 'headline', confidence: 0.85 };
  }

  if (fontSize >= 24) {
    return { type: 'headline', confidence: 0.7 };
  }

  // Subheadline: second largest or medium size
  if (sizeRank === 1 && sortedSizes.length > 2) {
    return { type: 'subheadline', confidence: 0.8 };
  }

  if (fontSize >= 16 && fontSize < 24 && isBold) {
    return { type: 'subheadline', confidence: 0.7 };
  }

  if (fontSize >= 18 && fontSize < 24) {
    return { type: 'subheadline', confidence: 0.65 };
  }

  // Caption: very small text
  if (fontSize <= 11) {
    return { type: 'caption', confidence: 0.8 };
  }

  // Body: medium size, not bold, longer text
  if (node.characters.trim().length > 50 && !isBold) {
    return { type: 'body', confidence: 0.75 };
  }

  if (fontSize >= 12 && fontSize <= 16) {
    return { type: 'body', confidence: 0.6 };
  }

  return { type: 'other', confidence: 0.4 };
}

/**
 * Recursively find all text nodes within a given node.
 */
function findTextNodes(node: SceneNode): TextNode[] {
  if (node.type === 'TEXT') {
    return [node];
  }
  if ('children' in node) {
    const results: TextNode[] = [];
    for (const child of node.children) {
      results.push(...findTextNodes(child));
    }
    return results;
  }
  return [];
}

/**
 * Scan a frame/group and detect all text layers with classifications.
 */
export function detectTextLayers(root: SceneNode): DetectedTextLayer[] {
  const textNodes = findTextNodes(root);
  if (textNodes.length === 0) return [];

  // Collect all font sizes for relative classification
  const allFontSizes = textNodes.map(n => resolveFontSize(n));

  return textNodes.map((node, index) => {
    const fontSize = allFontSizes[index];
    const fontStyle = resolveFontStyle(node);
    const { type, confidence } = classifyTextLayer(node, fontSize, fontStyle, allFontSizes);

    return {
      id: node.id,
      name: node.name,
      currentText: node.characters,
      type,
      fontSize,
      fontStyle,
      confidence,
    };
  });
}

/**
 * Sort detected layers by their visual hierarchy:
 * headline > subheadline > cta > body > caption > other
 */
export function sortByHierarchy(layers: DetectedTextLayer[]): DetectedTextLayer[] {
  const order: Record<TextLayerType, number> = {
    headline: 0,
    subheadline: 1,
    cta: 2,
    body: 3,
    caption: 4,
    other: 5,
  };

  return [...layers].sort((a, b) => {
    const typeCompare = order[a.type] - order[b.type];
    if (typeCompare !== 0) return typeCompare;
    return b.fontSize - a.fontSize;
  });
}
