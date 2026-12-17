# RTMPose-m (body, 17 joints)

From OpenMMLab MMPose (Apache-2.0): `rtmpose-m_simcc-body7_pt-body7_420e-256x192-e48f03d0_20230504` (ONNX).
The weights are stored as float16 to halve the download (`tools/pose-bench/half.py`); the model computes in float32,
so its results match the original (see `tools/pose-bench/README.md`).

Trained on "Body7", a mix of seven public pose datasets (COCO, AI Challenger, CrowdPose, MPII, sub-JHMDB, Halpe,
PoseTrack18). Some of those datasets are released for research use only: check before commercial use.
