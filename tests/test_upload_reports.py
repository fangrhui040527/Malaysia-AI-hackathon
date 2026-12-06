from spine_service.reports import body_report
from tests.test_wording import assert_plain


def test_limited_upload_keeps_coverage_in_saved_report_without_clean_bill():
    text = body_report({"mode": "badminton", "flags": [], "stats": {
        "upload": 1, "detected_reps": 10, "usable_reps": 4, "target_reps": 10, "limited": 1,
    }}, "2026-12-06")
    assert "Limited assessment" in text
    assert "4 clear lunges out of 10 seen" in text
    assert "No findings." not in text
    assert_plain(text)


def test_normal_live_report_says_no_findings():
    text = body_report({"mode": "badminton", "flags": []}, "2026-12-06")
    assert "No findings." in text
    assert_plain(text)
