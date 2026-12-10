# Offline AI-image model notice

This directory packages the ONNX FP16 image-classification weights and required configuration for `Tamarillo/ai-image-forensics-guard-tiny`.

- Source: https://huggingface.co/Tamarillo/ai-image-forensics-guard-tiny
- Source revision: `9d975a9c7f674f9a3927fb6e62b90486efb37ce5`
- License: Apache License 2.0; see [LICENSE](./LICENSE).
- Model file: `onnx/model_fp16.onnx` (43,879,757 bytes).
- Expected SHA-256: `8730d77c8aa25e2a8e5f01e577f9ec8cd0c05f278fec778569d96074b1a3cae2`.

The upstream model card reports imperfect performance on out-of-domain and recompressed images. This app treats its output as a review aid only; the score is not calibrated for CivicQueue reports and must not be used as sole evidence for rejecting or verifying a report.
