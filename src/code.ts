import { detectTextLayers, sortByHierarchy } from './text-detector';
import { generateVariations, applyVariationToFrame, parseCSV, generateCSVTemplate } from './variation-engine';
import { UIToCodeMessage, DetectedTextLayer, VariationSet } from './types';

// Store the original text values for preview reset
let originalTextValues: Record<string, string> = {};
let currentSourceFrame: FrameNode | ComponentNode | InstanceNode | null = null;
let currentLayers: DetectedTextLayer[] = [];

figma.showUI(__html__, {
  width: 520,
  height: 680,
  themeColors: true,
  title: 'Creative Variations Generator',
});

/**
 * Get the selected frame to scan for text layers.
 */
function getSelectedFrame(): FrameNode | ComponentNode | InstanceNode | null {
  const selection = figma.currentPage.selection;
  if (selection.length === 0) return null;

  const node = selection[0];
  if (
    node.type === 'FRAME' ||
    node.type === 'COMPONENT' ||
    node.type === 'INSTANCE'
  ) {
    return node;
  }

  // If a text node or other element is selected, try its parent
  let parent = node.parent;
  while (parent) {
    if (
      parent.type === 'FRAME' ||
      parent.type === 'COMPONENT' ||
      parent.type === 'INSTANCE'
    ) {
      return parent as FrameNode | ComponentNode | InstanceNode;
    }
    parent = parent.parent;
  }

  return null;
}

/**
 * Scan the selected frame and send results to UI.
 */
function scanSelection(): void {
  const frame = getSelectedFrame();
  if (!frame) {
    figma.ui.postMessage({
      type: 'scan-error',
      message: 'Please select a frame, component, or instance to scan for text layers.',
    });
    return;
  }

  currentSourceFrame = frame;
  const layers = sortByHierarchy(detectTextLayers(frame));
  currentLayers = layers;

  // Store original values for preview reset
  originalTextValues = {};
  for (const layer of layers) {
    originalTextValues[layer.id] = layer.currentText;
  }

  figma.ui.postMessage({
    type: 'scan-result',
    layers,
    frameName: frame.name,
  });
}

/**
 * Handle messages from the UI.
 */
figma.ui.onmessage = async (msg: UIToCodeMessage) => {
  switch (msg.type) {
    case 'scan-selection':
      scanSelection();
      break;

    case 'scan-page': {
      // Scan all top-level frames on the page
      const frames = figma.currentPage.children.filter(
        n => n.type === 'FRAME' || n.type === 'COMPONENT'
      );
      if (frames.length === 0) {
        figma.ui.postMessage({
          type: 'scan-error',
          message: 'No frames found on the current page.',
        });
        return;
      }
      // Use the first frame or the selected one
      const selected = getSelectedFrame();
      const target = selected || frames[0];
      if (
        target.type === 'FRAME' ||
        target.type === 'COMPONENT' ||
        target.type === 'INSTANCE'
      ) {
        currentSourceFrame = target;
        const layers = sortByHierarchy(detectTextLayers(target));
        currentLayers = layers;
        originalTextValues = {};
        for (const layer of layers) {
          originalTextValues[layer.id] = layer.currentText;
        }
        figma.ui.postMessage({
          type: 'scan-result',
          layers,
          frameName: target.name,
        });
      }
      break;
    }

    case 'generate-variations': {
      if (!currentSourceFrame) {
        figma.ui.postMessage({
          type: 'generation-error',
          message: 'No source frame selected. Please scan a frame first.',
        });
        return;
      }

      try {
        const count = await generateVariations(currentSourceFrame, msg.variations);
        figma.ui.postMessage({
          type: 'generation-complete',
          count,
        });
        figma.notify(`Generated ${count} variation${count !== 1 ? 's' : ''} successfully!`);
      } catch (error) {
        figma.ui.postMessage({
          type: 'generation-error',
          message: error instanceof Error ? error.message : 'Unknown error during generation.',
        });
      }
      break;
    }

    case 'preview-variation': {
      if (!currentSourceFrame) return;

      try {
        await applyVariationToFrame(currentSourceFrame, msg.variation);
        figma.ui.postMessage({ type: 'preview-applied' });
      } catch (error) {
        figma.ui.postMessage({
          type: 'generation-error',
          message: 'Failed to apply preview.',
        });
      }
      break;
    }

    case 'reset-preview': {
      if (!currentSourceFrame || Object.keys(originalTextValues).length === 0) return;

      try {
        const resetVariation: VariationSet = {
          id: 'reset',
          name: 'Reset',
          textValues: originalTextValues,
        };
        await applyVariationToFrame(currentSourceFrame, resetVariation);
        figma.ui.postMessage({ type: 'preview-reset' });
      } catch (error) {
        figma.ui.postMessage({
          type: 'generation-error',
          message: 'Failed to reset preview.',
        });
      }
      break;
    }

    case 'import-csv': {
      // Build a map from layer name → layer ID for CSV import
      const layerIdMap: Record<string, string> = {};
      for (const layer of currentLayers) {
        layerIdMap[layer.name] = layer.id;
        layerIdMap[layer.id] = layer.id;
      }

      const variations = parseCSV(msg.csvContent, layerIdMap);
      figma.ui.postMessage({
        type: 'csv-parsed',
        variations,
      });
      break;
    }

    case 'export-csv': {
      const csvContent = generateCSVTemplate(msg.layers);
      figma.ui.postMessage({
        type: 'csv-export',
        csvContent,
      });
      break;
    }

    case 'resize': {
      figma.ui.resize(msg.width, msg.height);
      break;
    }
  }
};

// Listen for selection changes
figma.on('selectionchange', () => {
  // Auto-scan when selection changes (only if the new selection is a valid frame)
  const frame = getSelectedFrame();
  if (frame && frame !== currentSourceFrame) {
    scanSelection();
  }
});
