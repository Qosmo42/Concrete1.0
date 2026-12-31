/**
 * CircuitLoft — Phase 53 Page 3 Full-Width Advanced Physics, Datasheet & Quiz View
 *
 * Rendered with ZERO 3D canvas overhead (LearningEngine3D is paused at 0% GPU while active):
 * 1. Primary Engineering Equation + Single Compact Numerical Calculator
 * 2. Deep Datasheet Parameter Mastery Cards (4–5 cards, strict KaTeX + real-world pitfall notes)
 * 3. Commercial Sub-Model Datasheet Comparison Table (1-click inspect in 3D)
 * 4. Clean 3-Question Quick Check Quiz with persistent score & bilingual explanations
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Eye,
  HelpCircle,
  RotateCcw,
  Table2,
  XCircle,
} from 'lucide-react';
import type {
  ComponentLesson,
  LearningSubModelItem,
  LessonAdvancedGuide,
  LessonQuizQuestion,
} from '../core/learning';
import { MathText } from './MathText';

export interface LearningPage3DatasheetProps {
  lang: 'fa' | 'en';
  lesson: ComponentLesson;
  guide: LessonAdvancedGuide;
  subModels: LearningSubModelItem[];
  activeSubModelCatalogId: string | null;
  onSelectSubModelAndInspect3D: (catalogId: string) => void;
  quizAnswers: Record<number, number>;
  onQuizSelect: (lessonId: string, qIdx: number, optIdx: number) => void;
  onQuizReset: (lessonId: string) => void;
}

export const LearningPage3Datasheet: React.FC<LearningPage3DatasheetProps> = ({
  lang,
  lesson,
  guide,
  subModels,
  activeSubModelCatalogId,
  onSelectSubModelAndInspect3D,
  quizAnswers,
  onQuizSelect,
  onQuizReset,
}) => {
  const isFa = lang === 'fa';
  const calc = guide.calculator;

  // Compact numerical calculator local state (resets cleanly on lesson change)
  const [calcValues, setCalcValues] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const inp of calc.inputs) init[inp.key] = inp.defaultValue;
    return init;
  });

  useEffect(() => {
    const init: Record<string, number> = {};
    for (const inp of calc.inputs) init[inp.key] = inp.defaultValue;
    setCalcValues(init);
  }, [lesson.id, calc]);

  const calcResult = useMemo(() => calc.compute(calcValues), [calc, calcValues]);

  // Combine lesson.quiz + guide.extraQuiz to guarantee a balanced 3-question check at the bottom
  const combinedQuiz: LessonQuizQuestion[] = useMemo(() => {
    const base = [...(lesson.quiz ?? [])];
    for (const extra of guide.extraQuiz ?? []) {
      if (base.length < 3) base.push(extra);
    }
    return base.slice(0, 3);
  }, [lesson.quiz, guide.extraQuiz]);

  const answeredCount = Object.keys(quizAnswers).length;
  const correctCount = combinedQuiz.reduce(
    (acc, q, idx) => acc + (quizAnswers[idx] === q.correctIndex ? 1 : 0),
    0
  );

  const activeCid = activeSubModelCatalogId ?? subModels[0]?.catalogId ?? lesson.catalogId;

  return (
    <div className="vc-learn-p3-scroll vc-scroll" data-testid="learn-page3-view">
      <div className="vc-learn-p3-container">
        {/* SECTION 1: Hero Governing Equation + Compact Numerical Calculator */}
        <section className="vc-learn-p3-hero-grid" aria-label="Core Equation and Calculator">
          <div className="vc-learn-p3-hero-eq-card">
            <div className="vc-learn-p3-kicker">
              <BookOpen size={14} style={{ color: lesson.accentHex }} />
              <span>{isFa ? 'رابطه بنیادین و رفتار فیزیکی' : 'Governing Equation & Core Physics'}</span>
            </div>
            <h2 className="vc-learn-p3-title">
              <MathText text={isFa ? lesson.titleFa : lesson.titleEn} />
            </h2>
            <p className="vc-learn-p3-lead">
              <MathText text={isFa ? lesson.summaryFa : lesson.summaryEn} />
            </p>
            <div className="vc-learn-p3-formula-box" dir="ltr">
              <MathText text={lesson.formulaLtr} />
            </div>
          </div>

          <div className="vc-learn-p3-calc-card" data-testid="learn-p3-calculator">
            <div className="vc-learn-p3-kicker">
              <Calculator size={14} style={{ color: 'var(--accent)' }} />
              <span>{isFa ? calc.titleFa : calc.titleEn}</span>
            </div>
            <div className="vc-learn-p3-calc-formula" dir="ltr">
              <MathText text={calc.formulaLtr} />
            </div>

            <div className="vc-learn-p3-calc-inputs">
              {calc.inputs.map((inp) => (
                <label key={inp.key} className="vc-learn-p3-calc-field">
                  <span>{isFa ? inp.labelFa : inp.labelEn}</span>
                  <div className="vc-learn-p3-calc-input-wrap" dir="ltr">
                    <input
                      type="number"
                      min={inp.min}
                      max={inp.max}
                      step={inp.step}
                      value={calcValues[inp.key] ?? inp.defaultValue}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        if (Number.isFinite(next)) {
                          setCalcValues((prev) => ({ ...prev, [inp.key]: next }));
                        }
                      }}
                      data-testid={`learn-p3-calc-input-${inp.key}`}
                    />
                    <span className="vc-learn-p3-calc-unit">{inp.unitLtr}</span>
                  </div>
                </label>
              ))}
            </div>

            <div className="vc-learn-p3-calc-output" data-testid="learn-p3-calc-output">
              <div className="vc-learn-p3-calc-out-label">
                {isFa ? calcResult.labelFa : calcResult.labelEn}
              </div>
              <div className="vc-learn-p3-calc-out-val eng-ltr" dir="ltr">
                {calcResult.valueLtr}
              </div>
              <div className="vc-learn-p3-calc-out-note">
                <MathText text={isFa ? calcResult.noteFa : calcResult.noteEn} />
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: Deep Datasheet Parameter Cards */}
        <section className="vc-learn-p3-section" aria-label="Datasheet Parameters">
          <div className="vc-learn-p3-sec-head">
            <h3>{isFa ? 'درک عمیق پارامترهای دیتاشیت و خطاهای رایج مدار واقعی' : 'Datasheet Parameters & Real-World Design Pitfalls'}</h3>
            <span className="vc-badge">
              <span className="eng-ltr-inline">{guide.datasheetParams.length}</span>{' '}
              {isFa ? 'پارامتر' : guide.datasheetParams.length === 1 ? 'param' : 'params'}
            </span>
          </div>

          <div className="vc-learn-p3-param-grid" data-testid="learn-p3-datasheet-params">
            {guide.datasheetParams.map((param) => (
              <article key={param.id} className="vc-learn-p3-param-card">
                <div className="vc-learn-p3-param-head">
                  <span className="vc-learn-p3-param-sym eng-ltr" dir="ltr">
                    <MathText text={param.symbolLtr} />
                  </span>
                  <span className="vc-badge eng-ltr" style={{ fontSize: 10.5 }} dir="ltr">
                    {param.typicalRangeLtr}
                  </span>
                </div>

                <h4 className="vc-learn-p3-param-name">
                  <MathText text={isFa ? param.nameFa : param.nameEn} />
                </h4>

                <p className="vc-learn-p3-param-desc">
                  <MathText text={isFa ? param.explanationFa : param.explanationEn} />
                </p>

                <div className="vc-learn-p3-param-formula" dir="ltr">
                  <MathText text={param.formulaLtr} />
                </div>

                <div className="vc-learn-p3-pitfall">
                  <AlertTriangle size={13} style={{ color: '#f59e0b', flexShrink: 0, marginTop: 2 }} />
                  <span>
                    <strong>{isFa ? 'نکته بحرانی مدار واقعی: ' : 'Real-Circuit Pitfall: '}</strong>
                    <MathText text={isFa ? param.pitfallFa : param.pitfallEn} />
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* SECTION 3: Commercial Sub-Model Datasheet Comparison Table */}
        {subModels.length >= 1 && (
          <section className="vc-learn-p3-section" aria-label="Commercial Sub-Model Comparison">
            <div className="vc-learn-p3-sec-head">
              <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Table2 size={16} style={{ color: 'var(--accent)' }} />
                <span>
                  {isFa
                    ? `جدول مقایسه واقعی زیرمدل‌های تجاری این خانواده (${subModels.length} مدل)`
                    : `Commercial Sub-Model Datasheet Comparison (${subModels.length} parts)`}
                </span>
              </h3>
            </div>

            <div className="vc-learn-p3-table-wrap" data-testid="learn-p3-comparison-table">
              <table className="vc-learn-p3-table">
                <thead>
                  <tr>
                    <th>{isFa ? 'مدل / کد قطعه' : 'Part / Model'}</th>
                    {guide.comparisonColumns.map((col) => (
                      <th key={col.key}>{isFa ? col.labelFa : col.labelEn}</th>
                    ))}
                    <th>{isFa ? 'مزیت و کاربرد کلیدی' : 'Key Engineering Point'}</th>
                    <th style={{ textAlign: 'center' }}>{isFa ? 'نمای ۳بعدی' : '3D View'}</th>
                  </tr>
                </thead>
                <tbody>
                  {subModels.map((item) => {
                    const isCur = item.catalogId === activeCid;
                    return (
                      <tr key={item.catalogId} className={isCur ? 'active' : ''}>
                        <td>
                          <div className="vc-learn-p3-part-cell">
                            <strong className="eng-ltr">{item.partNumber}</strong>
                            <span>{isFa ? item.shortLabelFa : item.shortLabelEn}</span>
                          </div>
                        </td>
                        {guide.comparisonColumns.map((col) => (
                          <td key={col.key} className="eng-ltr" dir="ltr">
                            {item.specCols[col.key] ?? '—'}
                          </td>
                        ))}
                        <td className="vc-learn-p3-point-cell">
                          <MathText text={isFa ? item.pointFa : item.pointEn} />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className={`vc-btn ${isCur ? 'vc-btn-primary' : 'vc-btn-surface'}`}
                            style={{ height: 26, paddingInline: 9, fontSize: 10.5 }}
                            onClick={() => onSelectSubModelAndInspect3D(item.catalogId)}
                            data-testid={`learn-p3-inspect-${item.catalogId}`}
                          >
                            <Eye size={11} />
                            <span>{isFa ? 'مشاهده' : 'Inspect'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* SECTION 4: Clean 3-Question Quick Check Quiz */}
        {combinedQuiz.length > 0 && (
          <section className="vc-learn-p3-section" aria-label="Quick Check Quiz" data-testid="learn-p3-quiz">
            <div className="vc-learn-p3-sec-head">
              <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <HelpCircle size={16} style={{ color: 'var(--accent)' }} />
                <span>{isFa ? 'آزمون سریع ارزیابی مهندسی' : 'Quick Engineering Check Quiz'}</span>
              </h3>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span
                  className={`vc-badge eng-ltr ${
                    answeredCount === combinedQuiz.length && correctCount === combinedQuiz.length
                      ? 'vc-badge-emerald'
                      : ''
                  }`}
                  style={{ fontSize: 11, fontWeight: 800 }}
                >
                  {correctCount} / {combinedQuiz.length}
                </span>
                {answeredCount > 0 && (
                  <button
                    type="button"
                    className="vc-btn vc-btn-surface"
                    style={{ height: 26, paddingInline: 9, fontSize: 11 }}
                    onClick={() => onQuizReset(lesson.id)}
                    data-testid="learn-p3-quiz-reset"
                  >
                    <RotateCcw size={11} />
                    <span>{isFa ? 'تکرار آزمون' : 'Retry Quiz'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="vc-learn-p3-quiz-grid">
              {combinedQuiz.map((q, qIdx) => {
                const chosen = quizAnswers[qIdx];
                const isAnswered = chosen !== undefined;
                const opts = isFa ? q.optionsFa : q.optionsEn;
                const letters = ['A', 'B', 'C', 'D'];
                return (
                  <div key={qIdx} className="vc-learn-p3-quiz-card">
                    <div className="vc-learn-p3-quiz-q">
                      <span className="vc-learn-quiz-qnum eng-ltr">{qIdx + 1}.</span>
                      <span><MathText text={isFa ? q.questionFa : q.questionEn} /></span>
                    </div>
                    <div className="vc-learn-quiz-opts">
                      {opts.map((optText, optIdx) => {
                        const isChosen = chosen === optIdx;
                        const isCorrect = optIdx === q.correctIndex;
                        let stateClass = '';
                        if (isAnswered) {
                          if (isCorrect) stateClass = 'correct';
                          else if (isChosen) stateClass = 'wrong';
                        }
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            className={`vc-learn-quiz-opt ${stateClass}`}
                            disabled={isAnswered}
                            onClick={() => onQuizSelect(lesson.id, qIdx, optIdx)}
                            data-testid={`learn-quiz-q${qIdx}-opt${optIdx}`}
                          >
                            <span className="vc-learn-quiz-letter eng-ltr">{letters[optIdx] ?? optIdx + 1}</span>
                            <span style={{ flex: 1, textAlign: 'start' }}>
                              <MathText text={optText} />
                            </span>
                            {isAnswered && isCorrect && (
                              <CheckCircle2 size={14} style={{ color: '#34d399', flexShrink: 0 }} />
                            )}
                            {isAnswered && isChosen && !isCorrect && (
                              <XCircle size={14} style={{ color: '#f87171', flexShrink: 0 }} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {isAnswered && (
                      <div
                        className={`vc-learn-quiz-explain ${chosen === q.correctIndex ? 'correct' : 'wrong'}`}
                        data-testid={`learn-quiz-explain-${qIdx}`}
                      >
                        <MathText text={isFa ? q.explanationFa : q.explanationEn} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
