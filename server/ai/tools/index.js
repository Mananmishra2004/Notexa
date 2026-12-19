import { z } from 'zod';
import { createPdfTools } from './pdfTools.js';
import { createQuestionTools } from './questionTools.js';

function cleanJsonSchemaForGemini(schema) {
  if (!schema || typeof schema !== 'object') return { type: 'object', properties: {} };
  const clone = { ...schema };
  delete clone.$schema;
  delete clone.additionalProperties;

  if (clone.properties && typeof clone.properties === 'object') {
    const nextProps = {};
    for (const [k, v] of Object.entries(clone.properties)) {
      nextProps[k] = cleanJsonSchemaForGemini(v);
    }
    clone.properties = nextProps;
  }
  if (clone.items) {
    clone.items = cleanJsonSchemaForGemini(clone.items);
  }
  return clone;
}

export function createToolsForContext(trustedCtx) {
  const tools = [
    ...createPdfTools(trustedCtx),
    ...createQuestionTools(trustedCtx),
  ];

  const byName = new Map(tools.map((tool) => [tool.name, tool]));

  const declarations = tools.map((tool) => {
    let parameters = { type: 'object', properties: {} };
    try {
      parameters = cleanJsonSchemaForGemini(z.toJSONSchema(tool.schema));
    } catch {
      parameters = { type: 'object', properties: {} };
    }
    return {
      type: 'function',
      name: tool.name,
      description: tool.description,
      parameters,
    };
  });

  return { tools, byName, declarations };
}
