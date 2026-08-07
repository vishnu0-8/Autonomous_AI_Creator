import 'server-only';

import type { TopicCategory } from '@/lib/discovery/types';

const CATEGORY_KEYWORDS: Record<TopicCategory, string[]> = {
  LLMs: ['llm', 'large language model', 'gpt-', 'chatgpt', 'claude', 'gemini', 'language model', 'chatbot', 'transformer model'],
  Agents: ['agent', 'agentic', 'autonomous agent', 'multi-agent', 'copilot', 'ai assistant'],
  Robotics: ['robot', 'robotics', 'humanoid', 'drone', 'autonomous vehicle', 'self-driving'],
  'Open Source': ['open source', 'open-source', 'open weights', 'huggingface', 'apache license', 'mit license', 'github repo'],
  'AI Security': ['security', 'vulnerability', 'jailbreak', 'alignment', 'ai safety', 'red team', 'exploit', 'adversarial', 'privacy breach'],
  Research: ['paper', 'research', 'arxiv', 'study finds', 'benchmark', 'dataset release', 'researchers'],
  'Developer Tools': ['sdk', 'api release', 'framework', 'developer tool', 'ide', 'cli tool', 'plugin', 'library release'],
  Infrastructure: ['gpu', 'chip', 'data center', 'datacenter', 'cloud computing', 'nvidia', 'tpu', 'inference cost', 'compute cluster'],
  AI: ['artificial intelligence', 'machine learning', 'neural network', 'deep learning', 'generative ai'],
};

// Category precedence when multiple categories tie on keyword-hit count (more specific first).
const CATEGORY_PRECEDENCE: TopicCategory[] = [
  'LLMs',
  'Agents',
  'Robotics',
  'Open Source',
  'AI Security',
  'Research',
  'Developer Tools',
  'Infrastructure',
  'AI',
];

/** Deterministic keyword-based classifier \u2014 fast, free, no external LLM call required. */
export function categorizeTopic(title: string, summary: string): TopicCategory {
  const text = `${title} ${summary}`.toLowerCase();

  let bestCategory: TopicCategory = 'AI';
  let bestScore = 0;

  for (const category of CATEGORY_PRECEDENCE) {
    const keywords = CATEGORY_KEYWORDS[category];
    const score = keywords.reduce((count, keyword) => (text.includes(keyword) ? count + 1 : count), 0);
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }

  return bestCategory;
}
