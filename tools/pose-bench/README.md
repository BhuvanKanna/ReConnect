# Pose model benchmark

How the camera's pose models were chosen. Each model sees the same crop around one person and is scored
against COCO val2017's hand-labelled joints. 160 photos with one clearly visible person each; 101 of them show
only part of the body.

```bash
pip install mediapipe onnxruntime rtmlib opencv-python-headless numpy onnx
curl -LO http://images.cocodataset.org/annotations/annotations_trainval2017.zip
unzip annotations_trainval2017.zip annotations/person_keypoints_val2017.json
python pick.py                                                   # picks and downloads the photos
python run.py ../../vendor/mediapipe/pose_landmarker_heavy.task  # scores the models
python half.py rtmpose-m.onnx rtmpose-m-f16w.onnx                # float16 weights, float32 maths
```

Results (2026-12-17). Joint error is the distance to the labelled joint as a share of body size; angle error
compares elbow, shoulder, hip and knee angles with the ones the labels give.

| Model | People found | Joint error (mean / median) | Within 10% of body size | Angle error (mean / median) |
| --- | --- | --- | --- | --- |
| MediaPipe Pose heavy | 149 / 160 | 4.9% / 2.7% | 90.9% | 11.0° / 5.3° |
| RTMPose-s | 160 / 160 | 3.8% / 2.3% | 94.2% | 9.0° / 4.8° |
| **RTMPose-m (used)** | 160 / 160 | 3.0% / 1.9% | 96.6% | 7.9° / 4.4° |
| RTMPose-m, float16 weights (the shipped file) | 160 / 160 | 3.0% / 1.9% | 96.5% | 8.0° / 4.3° |
| RTMPose-l | 160 / 160 | 2.9% / 1.7% | 96.8% | 8.1° / 4.3° |

RTMPose-l is no better than m at twice the size, so m is used. These are photos, many only part of a body;
a person standing facing the camera in good light does better. This measures where joints are found in the
picture, not clinical range-of-motion accuracy: that needs a comparison against a goniometer.
