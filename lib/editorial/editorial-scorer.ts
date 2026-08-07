import 'server-only';

import type { EditorialDecision, EditorialScores, LlmJudgmentOutput, RiskTolerance } from '@/lib/editorial/types';

const RISK_THRESHOLDS: Record<RiskTolerance, number> = {
  conservative: 70,
  moderate: 55,
  bold: 40,
};

export interface ReusedTopicScores {
  source_trust_score: number;
  freshness_score: number;
}

/** Pure, deterministic scoring/threshold logic \u2014 no I/O, easy to unit test. */
export class EditorialScorer {
  /** Combines the 5 LLM-judged dimensions with the 2 dimensions reused from Topic Discovery. */
  computeOverallScore(llm: LlmJudgmentOutput, reused: ReusedTopicScores): EditorialScores {
    const overall_editorial_score = Math.round(
      llm.novelty_score * 0.15 +
        llm.technical_depth_score * 0.2 +
        llm.educational_value_score * 0.15 +
        llm.community_interest_score * 0.1 +
        llm.research_importance_score * 0.15 +
        reused.source_trust_score * 0.15 +
        reused.freshness_score * 0.1
    );

    return {
      novelty_score: llm.novelty_score,
      technical_depth_score: llm.technical_depth_score,
      educational_value_score: llm.educational_value_score,
      community_interest_score: llm.community_interest_score,
      research_importance_score: llm.research_importance_score,
      source_trust_score: reused.source_trust_score,
      freshness_score: reused.freshness_score,
      overall_editorial_score,
    };
  }

  /** The persona's risk_tolerance sets the numeric acceptance bar; an explicit LLM reject is always final. */
  finalizeDecision(
    llmDecision: EditorialDecision,
    overallScore: number,
    riskTolerance: RiskTolerance
  ): { decision: EditorialDecision; overriddenByThreshold: boolean } {
    if (llmDecision === 'reject') {
      return { decision: 'reject', overriddenByThreshold: false };
    }

    const threshold = RISK_THRESHOLDS[riskTolerance];
    if (overallScore < threshold) {
      return { decision: 'reject', overriddenByThreshold: true };
    }

    return { decision: 'accept', overriddenByThreshold: false };
  }
}
