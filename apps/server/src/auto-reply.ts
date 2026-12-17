export type AutoReplyCandidate = {
  keyword: string;
  matchMode?: string;
  response: string;
  responseType?: string;
  priority: number;
  enabled: boolean;
  instanceId: string | null;
};

export function findMatchingKeywordRule<T extends AutoReplyCandidate>(
  message: string,
  instanceId: string,
  rules: T[],
): T | null {
  const normalizedMessage = message.trim().toLocaleLowerCase();
  if (!normalizedMessage) return null;
  const matching = rules
    .filter((rule) => rule.enabled && (!rule.instanceId || rule.instanceId === instanceId))
    .filter((rule) => {
      const keyword = rule.keyword.trim().toLocaleLowerCase();
      if (keyword === '*') return true;
      switch (rule.matchMode ?? 'contains') {
        case 'exact':
          return normalizedMessage === keyword;
        case 'begins_with':
          return normalizedMessage.startsWith(keyword);
        case 'ends_with':
          return normalizedMessage.endsWith(keyword);
        case 'contains':
        default:
          return normalizedMessage.includes(keyword);
      }
    })
    .sort((left, right) => right.priority - left.priority);
  return matching[0] ?? null;
}

export function findKeywordReply(message: string, instanceId: string, rules: AutoReplyCandidate[]): string | null {
  return findMatchingKeywordRule(message, instanceId, rules)?.response ?? null;
}

export function formatFaqMenu(questions: Array<{ question: string }>): string {
  return questions.map((item, index) => `${index + 1}. ${item.question}`).join('\n');
}

export function selectFaqMenuItem(input: string, count: number): number | null {
  const selection = input.trim();
  if (!/^\d+$/.test(selection)) return null;
  const index = Number(selection) - 1;
  return index >= 0 && index < count ? index : null;
}
