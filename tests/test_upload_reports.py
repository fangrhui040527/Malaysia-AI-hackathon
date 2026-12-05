from spine_service.reports import body_report


def test_limited_upload_keeps_coverage_in_saved_report_without_clean_bill():
    text = body_report({"mode": "badminton", "flags": [], "stats": {
        "upload": 1, "detected_reps": 10, "usable_reps": 4, "target_reps": 10, "limited": 1,
    }}, "2026-12-06")
    assert "Limited assessment" in text
    assert "4 usable" in text and "10 detected" in text
    assert "No repeated risk patterns." not in text


def test_normal_live_report_keeps_existing_wording():
    assert "No repeated risk patterns." in body_report({"mode": "badminton", "flags": []}, "2026-12-06")
