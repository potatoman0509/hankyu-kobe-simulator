export type EvalGrade = 'S' | 'A' | 'B' | 'C';

export interface StopEvaluationResult {
  stationName: string;
  stopErrorM: number; // Signed: negative = short, positive = overrun
  scheduleDelaySec: number; // Signed: negative = early, positive = late
  atsViolations: number;
  harshBrakes: number;
  score: number; // 0..100
  grade: EvalGrade;
  comment: string;
}

/**
 * Evaluate a player's station stop based on stopping accuracy, timetable punctuality,
 * ATS safety compliance, and ride comfort (jerk).
 */
export function evaluateStationStop(params: {
  stationName: string;
  stopErrorM: number;
  scheduleDelaySec: number;
  atsViolations: number;
  harshBrakes: number;
}): StopEvaluationResult {
  const absErr = Math.abs(params.stopErrorM);
  const absDelay = Math.abs(params.scheduleDelaySec);

  // Start at 100 and deduct based on real railway evaluation criteria
  let score = 100;

  // Stopping accuracy (0..40 pt deduction)
  if (absErr <= 0.5) {
    // Perfect stop bonus!
  } else if (absErr <= 2.0) {
    score -= Math.round((absErr - 0.5) * 4);
  } else if (absErr <= 8.0) {
    score -= Math.round(6 + (absErr - 2.0) * 3.5);
  } else {
    score -= Math.min(40, Math.round(27 + (absErr - 8.0) * 1.5));
  }

  // Timetable punctuality (0..25 pt deduction)
  if (absDelay > 5) {
    score -= Math.min(25, Math.round((absDelay - 5) * 0.45));
  }

  // Safety & comfort deductions
  score -= Math.min(30, params.atsViolations * 12);
  score -= Math.min(15, params.harshBrakes * 4);

  score = Math.max(0, Math.min(100, score));

  let grade: EvalGrade = 'C';
  let comment = '停止位置と速度管理を見直しましょう。';
  if (score >= 92) {
    grade = 'S';
    comment = '完璧な定時・定位置停車です！プロ並みの運転技術。';
  } else if (score >= 80) {
    grade = 'A';
    comment = '安定したスムーズな停車でした。';
  } else if (score >= 65) {
    grade = 'B';
    comment = '概ね良好ですが、ブレーキ開始位置を微調整するとさらに向上します。';
  }

  return {
    ...params,
    score,
    grade,
    comment,
  };
}
