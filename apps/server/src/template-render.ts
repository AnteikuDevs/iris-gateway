export type TemplateRenderResult = { message: string; missing: string[] };

export function renderTemplate(
  content: string,
  parameters: Record<string, string> = {},
): TemplateRenderResult {
  const placeholders = [...content.matchAll(/{{\s*([a-zA-Z][\w]*)\s*}}/g)].map((match) => match[1]);
  const missing = [...new Set(placeholders)].filter(
    (name) => !Object.prototype.hasOwnProperty.call(parameters, name),
  );
  const message = content.replace(
    /{{\s*([a-zA-Z][\w]*)\s*}}/g,
    (_match, name: string) => parameters[name] ?? '',
  );
  return { message, missing };
}
