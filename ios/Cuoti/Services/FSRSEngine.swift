import Foundation

enum FSRSRating: Int, CaseIterable, Identifiable {
    case again = 1
    case hard = 2
    case good = 3
    case easy = 4

    var id: Int { rawValue }

    var label: String {
        switch self {
        case .again: return "又错"
        case .hard:  return "蒙对"
        case .good:  return "想起"
        case .easy:  return "秒杀"
        }
    }
}

struct FSRSPreview: Equatable {
    let s: Double
    let d: Double
    let intervalDays: Int
    let nextReview: String
    let last: String
}

/// FSRS-4.5 自适应间隔复习引擎（与网页版 js/fsrs.js 参数与公式 100% 对齐）
enum FSRSEngine {
    static let weights: [Double] = [
        0.4, 0.6, 2.4, 5.8,
        4.93, 0.94, 0.86, 0.01,
        1.49, 0.14, 0.94, 2.18,
        0.05, 0.34, 1.26, 0.29, 2.61
    ]
    static let decay: Double = -0.5
    static let factor: Double = pow(0.9, 1.0 / decay) - 1.0 // 19/81
    static let desiredRetention: Double = 0.9
    static let maxDays: Int = 120

    private static func clamp(_ v: Double, _ lo: Double, _ hi: Double) -> Double {
        max(lo, min(hi, v))
    }

    private static func round2(_ v: Double) -> Double {
        (v * 100.0).rounded() / 100.0
    }

    static func initDifficulty(rating: Int) -> Double {
        clamp(weights[4] - Double(rating - 3) * weights[5], 1.0, 10.0)
    }

    static func initStability(rating: Int) -> Double {
        max(0.1, weights[rating - 1])
    }

    static func retrievability(elapsed: Int, stability: Double) -> Double {
        let s = max(0.1, stability)
        return pow(1.0 + factor * Double(elapsed) / s, decay)
    }

    static func nextInterval(stability: Double) -> Int {
        let iv = (stability / factor) * (pow(desiredRetention, 1.0 / decay) - 1.0)
        return max(1, min(maxDays, Int(iv.rounded())))
    }

    static func nextDifficulty(d: Double, rating: Int) -> Double {
        let nd = d - weights[6] * Double(rating - 3)
        let meanRev = weights[7] * initDifficulty(rating: 4) + (1.0 - weights[7]) * nd
        return clamp(meanRev, 1.0, 10.0)
    }

    static func nextRecallStability(d: Double, s: Double, r: Double, rating: Int) -> Double {
        let hardPenalty = (rating == 2) ? weights[15] : 1.0
        let easyBonus = (rating == 4) ? weights[16] : 1.0
        let inner = exp(weights[8]) * (11.0 - d) * pow(s, -weights[9]) * (exp((1.0 - r) * weights[10]) - 1.0) * hardPenalty * easyBonus
        return s * (1.0 + inner)
    }

    static func nextForgetStability(d: Double, s: Double, r: Double) -> Double {
        let val = weights[11] * pow(d, -weights[12]) * (pow(s + 1.0, weights[13]) - 1.0) * exp((1.0 - r) * weights[14])
        return max(0.2, val)
    }

    static func compute(question: Question, rating: FSRSRating, today: String) -> FSRSPreview {
        let r = rating.rawValue
        let d: Double
        let s: Double

        if let st = question.fsrs, st.s > 0, st.d > 0 {
            let elapsed = (st.last != nil && !(st.last!.isEmpty)) ? DateHelper.diffDays(from: st.last!, to: today) : 1
            let ret = retrievability(elapsed: elapsed, stability: st.s)
            d = nextDifficulty(d: st.d, rating: r)
            s = (r == 1) ? nextForgetStability(d: st.d, s: st.s, r: ret) : nextRecallStability(d: st.d, s: st.s, r: ret, rating: r)
        } else {
            d = initDifficulty(rating: r)
            s = initStability(rating: r)
        }

        let days = (r == 1) ? 1 : nextInterval(stability: s)
        return FSRSPreview(
            s: round2(s),
            d: round2(d),
            intervalDays: days,
            nextReview: DateHelper.addDays(today, by: days),
            last: today
        )
    }

    @discardableResult
    static func applyFSRS(to q: inout Question, rating: FSRSRating, today: String, elapsedSec: Int? = nil) -> FSRSPreview {
        let res = compute(question: q, rating: rating, today: today)
        q.fsrs = FSRSState(s: res.s, d: res.d, last: res.last)

        if rating == .again {
            q.consecutive_correct = 0
            q.interval_index = 0
            q.status = "待二刷"
        } else {
            q.consecutive_correct += 1
            q.interval_index = min(q.interval_index + (rating == .easy ? 2 : 1), CuotiConstants.classicIntervals.count - 1)
            if q.consecutive_correct >= 3 || (rating == .easy && res.intervalDays >= 14) {
                q.status = "已掌握"
            }
        }

        q.review_count += 1
        q.next_review = res.nextReview
        let sec = elapsedSec.flatMap { $0 > 0 ? $0 : nil }
        q.review_history.append(ReviewHistoryEntry(
            date: today,
            result: rating == .again ? "incorrect" : "correct",
            rating: rating.rawValue,
            next_review: res.nextReview,
            engine: "fsrs",
            elapsed_sec: sec
        ))
        q.u = Int64(Date().timeIntervalSince1970 * 1000)
        return res
    }

    @discardableResult
    static func applyClassic(to q: inout Question, correct: Bool, today: String, elapsedSec: Int? = nil) -> Int {
        let intervals = CuotiConstants.classicIntervals
        let days: Int
        if correct {
            let nextIdx = min(q.interval_index + 1, intervals.count - 1)
            days = intervals[nextIdx]
            q.interval_index = nextIdx
            q.consecutive_correct += 1
            if q.consecutive_correct >= 2 {
                q.status = "已掌握"
            }
        } else {
            days = intervals[0]
            q.interval_index = 0
            q.consecutive_correct = 0
            q.status = "待二刷"
        }

        q.review_count += 1
        q.next_review = DateHelper.addDays(today, by: days)
        let sec = elapsedSec.flatMap { $0 > 0 ? $0 : nil }
        q.review_history.append(ReviewHistoryEntry(
            date: today,
            result: correct ? "correct" : "incorrect",
            rating: correct ? 3 : 1,
            next_review: q.next_review,
            engine: "classic",
            elapsed_sec: sec
        ))
        q.u = Int64(Date().timeIntervalSince1970 * 1000)
        return days
    }

    static func previewClassicDays(for q: Question, correct: Bool) -> Int {
        let intervals = CuotiConstants.classicIntervals
        if !correct { return intervals[0] }
        return intervals[min(q.interval_index + 1, intervals.count - 1)]
    }
}
