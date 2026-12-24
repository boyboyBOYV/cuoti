import XCTest
@testable import Cuoti

final class CuotiTests: XCTestCase {

    func testFSRSInitialAndRecallProgression() {
        var q = Question(id: "20261224-01-01", created: "2026-12-24", module: "资料分析", question_text: "测试题干", correct_answer: "A")
        let pAgain = FSRSEngine.compute(question: q, rating: .again, today: "2026-12-24")
        let pGood = FSRSEngine.compute(question: q, rating: .good, today: "2026-12-24")
        let pEasy = FSRSEngine.compute(question: q, rating: .easy, today: "2026-12-24")

        XCTAssertEqual(pAgain.intervalDays, 1)
        XCTAssertEqual(pAgain.s, 0.4, accuracy: 0.01)
        XCTAssertEqual(pGood.s, 2.4, accuracy: 0.01)
        XCTAssertEqual(pEasy.s, 5.8, accuracy: 0.01)
        XCTAssertTrue(pEasy.intervalDays >= pGood.intervalDays)
        XCTAssertTrue(pEasy.intervalDays <= FSRSEngine.maxDays)

        // Apply 3 consecutive Good ratings -> should become 已掌握
        FSRSEngine.applyFSRS(to: &q, rating: .good, today: "2026-12-24")
        XCTAssertEqual(q.status, "待二刷")
        FSRSEngine.applyFSRS(to: &q, rating: .good, today: q.next_review)
        FSRSEngine.applyFSRS(to: &q, rating: .good, today: q.next_review)
        XCTAssertEqual(q.status, "已掌握")
        XCTAssertEqual(q.review_count, 3)

        // Getting it wrong resets consecutive_correct & status
        FSRSEngine.applyFSRS(to: &q, rating: .again, today: "2027-01-20")
        XCTAssertEqual(q.status, "待二刷")
        XCTAssertEqual(q.consecutive_correct, 0)
        XCTAssertEqual(q.next_review, "2027-01-21")
    }

    func testClassicIntervalsAndReset() {
        var q = Question(id: "20261224-02-02", created: "2026-12-24", module: "言语理解", question_text: "经典间隔测试", correct_answer: "B")
        let d1 = FSRSEngine.applyClassic(to: &q, correct: true, today: "2026-12-24")
        XCTAssertEqual(d1, 3) // index 0 -> 1 (INTERVALS[1] = 3)
        XCTAssertEqual(q.next_review, "2026-12-27")

        let d2 = FSRSEngine.applyClassic(to: &q, correct: true, today: "2026-12-27")
        XCTAssertEqual(d2, 7)

        let dWrong = FSRSEngine.applyClassic(to: &q, correct: false, today: "2027-01-03")
        XCTAssertEqual(dWrong, 1)
        XCTAssertEqual(q.interval_index, 0)
        XCTAssertEqual(q.consecutive_correct, 0)
        XCTAssertEqual(q.status, "待二刷")
    }

    func testQuestionCodableWebParity() throws {
        let webJSON = """
        {
          "id": "20261217-01-31",
          "created": "2026-12-17",
          "module": "资料分析",
          "question_no": "116",
          "question_type": "增长率计算",
          "material": "2025年全国一般公共预算收入...",
          "set_id": "set-1",
          "set_title": "资料第一篇",
          "set_index": 1,
          "page_key": "img-1",
          "page_keys": ["img-1"],
          "tags": ["同比", "基期"],
          "question_text": "同比增速约为多少？",
          "options": {"A": "5.2%", "B": "6.1%", "C": "7.4%", "D": "8.0%"},
          "user_answer": "A",
          "correct_answer": "B",
          "explanation": "1 题型识别...",
          "method": "百化分",
          "error_reason": "计算",
          "error_chain": "计算",
          "error_chain_note": "小数点移位",
          "fix": "先标单位再列式",
          "speed_note": "可快速定位",
          "status": "待二刷",
          "next_review": "2026-12-24",
          "interval_index": 1,
          "review_count": 2,
          "consecutive_correct": 1,
          "review_history": [{"date": "2026-12-18", "result": "correct", "rating": 3, "next_review": "2026-12-24", "engine": "fsrs"}],
          "fsrs": {"s": 2.4, "d": 4.93, "last": "2026-12-18"},
          "imgs": {"img-1": "space123/img-1.jpg"},
          "u": 1798000000000
        }
        """
        let data = try XCTUnwrap(webJSON.data(using: .utf8))
        let q = try JSONDecoder().decode(Question.self, from: data)
        XCTAssertEqual(q.id, "20261217-01-31")
        XCTAssertEqual(q.fsrs?.s, 2.4)
        XCTAssertEqual(q.imgs?["img-1"], "space123/img-1.jpg")
        XCTAssertEqual(q.sortedOptionKeys, ["A", "B", "C", "D"])
        XCTAssertTrue(q.isDue(today: "2026-12-24"))

        let reencoded = try JSONEncoder().encode(q)
        let roundTrip = try JSONDecoder().decode(Question.self, from: reencoded)
        XCTAssertEqual(roundTrip, q)
    }

    func testLooseImporterHandlesWebQuizPracticeAndDoubao() throws {
        // 1. quiz-practice format
        let quizJSON = """
        {"banks":[{"name":"行测","questions":[{"stem":"下面哪项正确？","options":[{"key":"A","text":"甲"},{"key":"B","text":"乙"}],"answer":["B"],"analysis":"选B。"}]}]}
        """
        let fromQuiz = try LooseImporter.parseQuestions(from: quizJSON, today: "2026-12-24")
        XCTAssertEqual(fromQuiz.count, 1)
        XCTAssertEqual(fromQuiz[0].correct_answer, "B")
        XCTAssertEqual(fromQuiz[0].options?["A"], "甲")

        // 2. Markdown-fenced Doubao Chinese-keyed JSON
        let doubao = """
        ```json
        {"错题":[{"模块":"政治理论","题干":"新质生产力的核心标志是什么？","选项":"A. 要素投入\\nB. 全要素生产率大幅提升\\nC. 规模扩张\\nD. 出口增加","正确答案":"选B","错因":"概念混淆"}]}
        ```
        """
        let fromDoubao = try LooseImporter.parseQuestions(from: doubao, today: "2026-12-24")
        XCTAssertEqual(fromDoubao.count, 1)
        XCTAssertEqual(fromDoubao[0].module, "政治理论")
        XCTAssertEqual(fromDoubao[0].correct_answer, "B")
        XCTAssertEqual(fromDoubao[0].error_reason, "概念混淆")
    }

    func testPDFExporterProducesValidPDF() throws {
        let sample = Question(
            id: "20261224-01-01",
            created: "2026-12-24",
            module: "数量关系",
            question_text: "甲乙两人同时从相距 120 公里的两地相向而行……",
            options: ["A": "2小时", "B": "3小时", "C": "4小时", "D": "5小时"],
            correct_answer: "B",
            explanation: "1 题型识别：行程问题。\n2 答案：B。"
        )
        let url = try XCTUnwrap(PDFExporter.generatePDF(questions: [sample]))
        let data = try Data(contentsOf: url)
        XCTAssertGreaterThan(data.count, 500)
        let header = String(data: data.prefix(5), encoding: .ascii)
        XCTAssertEqual(header, "%PDF-")
    }
}
