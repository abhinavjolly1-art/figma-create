/** Classification of a text layer based on its visual properties */
export type TextLayerType =
  | 'headline'
  | 'subheadline'
  | 'cta'
  | 'body'
  | 'caption'
  | 'other';

/** A detected text layer with its properties and classification */
export interface DetectedTextLayer {
  /** Figma node ID */
  id: string;
  /** Layer name in Figma */
  name: string;
  /** Current text content */
  currentText: string;
  /** Auto-detected classification */
  type: TextLayerType;
  /** Font size of the text */
  fontSize: number;
  /** Font weight/style */
  fontStyle: string;
  /** Confidence score of the classification (0-1) */
  confidence: number;
  /** User-assigned label (overrides auto-detected type) */
  userLabel?: string;
}

/** A set of text values for one variation */
export interface VariationSet {
  /** Unique identifier for this variation */
  id: string;
  /** User-friendly name for this variation */
  name: string;
  /** Map of layer ID to replacement text */
  textValues: Record<string, string>;
}

/** Message types from UI to plugin code */
export type UIToCodeMessage =
  | { type: 'scan-selection' }
  | { type: 'scan-page' }
  | { type: 'generate-variations'; variations: VariationSet[] }
  | { type: 'preview-variation'; variation: VariationSet }
  | { type: 'reset-preview' }
  | { type: 'import-csv'; csvContent: string }
  | { type: 'export-csv'; layers: DetectedTextLayer[] }
  | { type: 'resize'; width: number; height: number };

/** Message types from plugin code to UI */
export type CodeToUIMessage =
  | { type: 'scan-result'; layers: DetectedTextLayer[]; frameName: string }
  | { type: 'scan-error'; message: string }
  | { type: 'generation-complete'; count: number }
  | { type: 'generation-error'; message: string }
  | { type: 'preview-applied' }
  | { type: 'preview-reset' }
  | { type: 'csv-parsed'; variations: VariationSet[] }
  | { type: 'csv-export'; csvContent: string };
