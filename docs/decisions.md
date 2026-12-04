# Implementation decisions and team handoff

These supplement the supplied PDF's ADRs. They are local handoff notes; the team has not been messaged automatically.

| Decision | Reason | Consequence |
|---|---|---|
| Pretrained SpinePose medium, SIMSPINE v2, pinned checkpoint revision | Existing implementation plan's model choice; verified actual package API and CUDA execution | DINOv3 training and held-out accuracy comparison remain deferred; no winner claim |
| Top-down crop model through SpinePose RTMPose adapter | Browser already supplies one detected person crop | Production UI must provide detection, orientation and framing; no redundant detector/model download at service startup |
| Seven trunk landmarks, neck-to-hip | Verified pinned package metadata; head points excluded | 24 vertebrae are resampled illustrative rotations, not separate measurements |
| Bounded SimCC peak scores | Actual V2 outputs exceed 1, while contract confidence is 0–1 | Clipped scores are not calibrated probabilities |
| Skull and sagittal pelvis rotations added | PDF's phase-one skeleton includes both | Additive bone keys; UI must map these roots/parent relationships |
| Unmeasured regions and invalid geometry are unknown | Avoid plausible values for unavailable observations | UI keeps last skeleton grey until valid tracking resumes |
| Local summary endpoint | Shared aggregation for snapshot backend | Client sends compatible per-scan frames; three-repeat enforcement remains a client responsibility |
| Walking measures only levels | Existing plan excludes gait model and knees | No gait or leg analysis claims |
| Public-photo replay and synthetic fixtures are separate | User explicitly deferred webcam testing | Human calibration, repeatability and six real pose recordings remain pending |
| Local `/debug` harness | User requested human-style function/feature testing | Diagnostic test page, not Manning's production MediaPipe/three.js UI |

No person image is sent to external services by this service. Hi3D is used only to make a generic reference spine model from text-described images; the person's scan only tints and poses that model in the browser.
