# Third-party vision files

Focal's face, eye, body and object detection runs on these files, served from this folder. Photos are processed on the device.

- `human.esm.js`: @vladmandic/human 3.3.6 (MIT, see `LICENSE`), which bundles TensorFlow.js (Apache 2.0).
- `models/blazeface`, `models/facemesh`, `models/iris`: Google MediaPipe models (Apache 2.0).
- `models/movenet-lightning`: Google MoveNet (Apache 2.0).
- `models/centernet`: CenterNet object detector (MIT), trained on the COCO classes.

The models were taken unchanged from the npm package above.
