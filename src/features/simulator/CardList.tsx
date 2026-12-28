import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { formatWon } from "@/lib/format";
import { getCategoryLabel } from "@/lib/catalog/loadCatalog";
import { getCardAdvice, type CardAdviceMap } from "@/lib/benefits/cardAdvice";
import type { Category, CardType } from "@/types/card";
import type { CardEvaluation } from "@/types/recommendation";
import { useGeminiApiKey } from "@/contexts/useGeminiApiKey";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { MerchantOnlyChip } from "@/components/MerchantOnlyChip";

/** 적용된 실적 구간에서 이 카테고리의 브랜드 한정 혜택이 걸린 브랜드들 */
function limitedMerchants(evaluation: CardEvaluation, category: string): string[] {
  const tier = evaluation.tierIndex !== null ? evaluation.card.tiers[evaluation.tierIndex] : undefined;
  const ids = (tier?.benefits ?? []).filter((b) => b.category === category).flatMap((b) => b.merchants ?? []);
  return [...new Set(ids)];
}

interface CardListProps {
  evaluations: CardEvaluation[];
  cardTypes: CardType[];
  categories: Category[];
  onToggleCardType: (type: CardType) => void;
}

interface AiAdviceBoxProps {
  advice: string;
}

function AiAdviceBox({ advice }: AiAdviceBoxProps) {
  return (
    <div className="mb-3 flex items-start gap-2 rounded-lg bg-accent-soft px-3 py-2 text-xs text-indigo-800">
      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-ink" />
      <span>{advice}</span>
    </div>
  );
}

const CARD_TYPE_LABEL: Record<CardType, string> = {
  credit: "신용카드",
  check: "체크카드",
};

export function CardList({ evaluations, cardTypes, categories, onToggleCardType }: CardListProps) {
  const { apiKey } = useGeminiApiKey();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const bestNet = Math.max(0, ...evaluations.map((evaluation) => evaluation.netMonthlyBenefit));
  const [advice, setAdvice] = useState<CardAdviceMap>({});
  const [adviceLoading, setAdviceLoading] = useState(false);
  const [adviceError, setAdviceError] = useState(null as string | null);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleGetAdvice = async () => {
    if (!apiKey) {
      setAdviceError("AI 조언을 받으려면 먼저 지출 내역 가져오기 화면에서 Gemini API Key를 등록해 주세요.");
      return;
    }
    setAdviceLoading(true);
    setAdviceError(null);
    try {
      const result = await getCardAdvice(apiKey, evaluations, categories);
      if (!isMountedRef.current) return;
      setAdvice(result);
    } catch (error) {
      if (!isMountedRef.current) return;
      setAdviceError(error instanceof Error ? error.message : "AI 조언을 불러오지 못했습니다.");
    } finally {
      if (isMountedRef.current) setAdviceLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-line/80 bg-surface p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink">보유 카드 비교</h2>
        <div className="flex flex-wrap items-center gap-4">
          {(Object.keys(CARD_TYPE_LABEL) as CardType[]).map((type) => (
            <label key={type} className="flex items-center gap-1.5 text-sm text-ink-muted cursor-pointer">
              <input
                type="checkbox"
                checked={cardTypes.includes(type)}
                onChange={() => onToggleCardType(type)}
                className="h-4 w-4 rounded border-line-strong text-accent-ink"
              />
              {CARD_TYPE_LABEL[type]}
            </label>
          ))}
          <ErrorBoundary
            compact
            fallbackTitle="AI 조언 오류"
            fallbackMessage="AI 조언 기능을 불러오는 중 문제가 발생했습니다."
          >
            <button
              type="button"
              onClick={handleGetAdvice}
              disabled={adviceLoading || evaluations.length === 0}
              className="flex items-center gap-1.5 rounded-xl bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-ink transition hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {adviceLoading ? "AI 조언 생성 중..." : "AI 조언 받기"}
            </button>
          </ErrorBoundary>
        </div>
      </div>

      {adviceError && (
        <div className="mb-3 rounded-lg bg-cost-soft px-3 py-2 text-xs text-cost">{adviceError}</div>
      )}

      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-ink-subtle">
              <th scope="col" className="py-2 pr-4 font-medium">카드</th>
              <th scope="col" className="py-2 pr-4 font-medium">연회비</th>
              <th scope="col" className="py-2 pr-4 font-medium">실적 충족</th>
              <th scope="col" className="py-2 pr-4 font-medium">월 혜택액</th>
              <th scope="col" className="py-2 pr-4 font-medium">순혜택(연회비 반영)</th>
              <th scope="col" className="py-2 pr-4 font-medium">
                <span className="sr-only">상세보기</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {evaluations.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-sm text-ink-subtle">
                  선택한 카드 유형에 해당하는 카드가 없습니다.
                </td>
              </tr>
            )}
            {evaluations.map((evaluation, i) => {
              const netRatio = bestNet > 0 ? Math.max(0, evaluation.netMonthlyBenefit) / bestNet : 0;
              const isBest = i === 0 && evaluation.meetsMinimum && !evaluation.card.hasFallbackBenefitOnly;
              const isExpanded = expandedId === evaluation.card.id;
              const cardAdvice = advice[evaluation.card.id];

              return (
                <Fragment key={evaluation.card.id}>
                  {/* 처음엔 위에서부터 차례로 나타납니다 */}
                  <tr
                    style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                    className={`anim-rise-in border-b border-line transition-colors hover:bg-accent-soft/40 ${
                      isBest ? "bg-accent-soft/60" : ""
                    } ${isExpanded ? "border-b-0" : ""}`}
                  >
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2">
                        {isBest && (
                          <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            BEST
                          </span>
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <div className="font-medium text-ink">{evaluation.card.name}</div>
                            <span className="rounded-full bg-sunken px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                              {CARD_TYPE_LABEL[evaluation.card.cardType]}
                            </span>
                            {evaluation.card.hasFallbackBenefitOnly && (
                              <span
                                data-testid="fallback-benefit-badge"
                                className="rounded-full bg-mark-soft px-2 py-0.5 text-[10px] font-medium text-mark-ink"
                              >
                                기본 0.7% 추정
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-ink-subtle">{evaluation.card.issuer}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-ink-muted">{formatWon(evaluation.card.annualFee)}</td>
                    <td className="py-3 pr-4">
                      {evaluation.meetsMinimum ? (
                        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-gain">
                          충족
                        </span>
                      ) : (
                        <span className="rounded-full bg-cost-soft px-2 py-0.5 text-xs font-medium text-cost">
                          미충족
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-ink-muted">{formatWon(evaluation.totalMonthlyBenefit)}</td>
                    <td className="py-3 pr-4 font-semibold text-ink">
                      {formatWon(evaluation.netMonthlyBenefit)}
                      {/* 1위 대비 순혜택 비율 막대 */}
                      <span aria-hidden="true" className="mt-1 block h-1 w-20 overflow-hidden rounded-full bg-sunken">
                        <span
                          className="ratio-bar block h-full rounded-full bg-accent"
                          style={
                            { "--ratio": netRatio, transitionDelay: `${100 + Math.min(i, 8) * 40}ms` } as CSSProperties
                          }
                        />
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : evaluation.card.id)}
                        className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-subtle hover:bg-sunken"
                      >
                        상세
                        {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="border-b border-line bg-sunken/60">
                      <td colSpan={6} className="px-4 py-4">
                        {cardAdvice && (
                          <ErrorBoundary
                            compact
                            fallbackTitle="AI 조언 오류"
                            fallbackMessage="해당 카드의 AI 조언을 렌더링하는 중 오류가 발생했습니다."
                          >
                            <AiAdviceBox advice={cardAdvice} />
                          </ErrorBoundary>
                        )}
                        {evaluation.breakdown.length === 0 ? (
                          <p className="text-xs text-ink-subtle">
                            전월실적 조건을 충족하지 못해 현재 받는 카테고리별 혜택이 없습니다.
                          </p>
                        ) : (
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-line text-ink-subtle">
                                <th className="py-1.5 pr-4 font-medium">카테고리</th>
                                <th className="py-1.5 pr-4 font-medium">월 지출액</th>
                                <th className="py-1.5 pr-4 font-medium">월 혜택액</th>
                                <th className="py-1.5 pr-4 font-medium">한도</th>
                              </tr>
                            </thead>
                            <tbody>
                              {evaluation.breakdown
                                .slice()
                                .sort((a, b) => b.benefitAmount - a.benefitAmount)
                                .map((item) => (
                                  <tr key={item.category} className="border-b border-line last:border-b-0">
                                    <td className="py-1.5 pr-4 text-ink-muted">
                                      <span className="inline-flex flex-wrap items-center gap-1">
                                        {getCategoryLabel(categories, item.category)}
                                        {item.merchantLimited && (
                                          <MerchantOnlyChip
                                            merchants={limitedMerchants(evaluation, item.category)}
                                            assumed={item.merchantAssumed}
                                          />
                                        )}
                                      </span>
                                    </td>
                                    <td className="py-1.5 pr-4 text-ink-subtle">{formatWon(item.spend)}</td>
                                    <td className="py-1.5 pr-4 font-medium text-ink">
                                      {formatWon(item.benefitAmount)}
                                    </td>
                                    <td className="py-1.5 pr-4">
                                      {item.capped ? (
                                        <span className="rounded-full bg-mark-soft px-2 py-0.5 text-[10px] font-medium text-mark-ink">
                                          한도 초과
                                        </span>
                                      ) : (
                                        <span className="text-slate-300">-</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
