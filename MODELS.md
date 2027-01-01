# 사용한 인식 모델

모델 파일은 `public/models/`에 들어 있고, 앱은 다른 곳에서 모델을 내려받지 않는다.
앱이 실제로 쓰는 파일 이름과 크기, SHA-256은 `src/vision/manifest.json`에도 있다.

| 쓰는 곳 | 원본 | 버전 | 사용권 |
|---|---|---|---|
| 고양이 찾기와 윤곽 | RF-DETR Seg Nano (Roboflow) | `rf-detr-seg-n-ft.pth`, rfdetr 패키지로 내보냄 | Apache 2.0 |
| 얼굴 위치, 얼굴 48점(눈·귀) | `hugocornellier/cat_detection` 릴리스 `models-v1` | `cat_face_localizer.tflite`, `cat_face_landmarks_full.tflite` | **CC BY-NC 4.0 (비상업용)** |
| 몸 관절 17점(자세·꼬리 뿌리) | RTMPose-m AP-10K (OpenMMLab) | `rtmpose-m_simcc-ap10k_pt-aic-coco_210e-256x256-7a041aa1_20230206` | Apache 2.0 |
| 울음소리 | YAMNet (Google) | float32, 1판 | Apache 2.0 |
| 자세 판정 | 이 저장소에서 만듦 | `src/vision/posture-weights.json` | 저장소와 같음 |

얼굴 모델은 CatFLW 데이터셋(Martvel 외)으로 Hugo Cornellier가 학습시켰다. 앱 설정 화면에도 이 출처를 적는다.
**이 앱을 팔거나 광고를 붙이려면 얼굴 모델을 바꾸거나 따로 허락을 받아야 한다.**

SuperAnimal-Quadruped는 쓰지 않는다.

## 원본 파일

| 파일 | 받은 곳 | SHA-256 |
|---|---|---|
| `rf-detr-seg-n-ft.pth` | `https://storage.googleapis.com/rfdetr/rf-detr-seg-n-ft.pth` | `a44613a4ecd6b5ba61a62002c600b0b6cb7a9da2936a45317ec4b62c635fb99b` |
| `cat_face_localizer.tflite` | `https://github.com/hugocornellier/cat_detection/releases/tag/models-v1` | `a9621320ba8ca39b706c82649737c3cb72ef10ba37200ee91e84346600bee0c7` |
| `cat_face_landmarks_full.tflite` | 위와 같음 | `1a8b09c4b30a8211de89979244ab90e595935c27fdba1e64b433990f8a3a5b66` |
| RTMPose `end2end.onnx` | `https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-m_simcc-ap10k_pt-aic-coco_210e-256x256-7a041aa1_20230206.zip` | `1cfd1c86e0d9e5d5f95178bcd95ee9a4e8386a624cd3c57519f27ff58cac7f28` |
| `yamnet.tflite` | `https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite` | `4d8b4a53282dc83ef04e3e7dbc4fbc98082e34e44ed798e16c3a0cdd4c584faf` |

## 앱에 넣은 파일

| 파일 | 쓰는 기기와 바꾼 점 | 크기 | SHA-256 |
|---|---|---|---|
| `cat-detector-fp16.onnx` | 16비트 계산이 되는 GPU | 66MB | `955446fe4e954114425d5bab338e5cafc0c49f6d7effd2f43f683fce0f78a132` |
| `cat-detector-fp32.onnx` | 그 밖의 GPU(가중치만 16비트) | 66MB | `d5ce8cb8327c8af6ad09ee8a7d50e294c7bd5abe4e508e6ebcac673067cea336` |
| `cat-detector-int8.onnx` | CPU. 행렬 곱 가중치만 8비트 | 42MB | `c941d0722d429ecd28c95fcbd7b331bf2617fdf58f938985a00be9de1f1bccbc` |
| `cat-face-locator.onnx` | 모든 기기(가중치만 16비트) | 17MB | `90d9ba384190b94b6efa32bc6603180551fb09de2407011458a57d46c6848bd7` |
| `cat-face-mesh.onnx` | 모든 기기(가중치만 16비트, 점별 확신도 출력 추가) | 12MB | `07368b02ce7bd5808e0546330d045322f2ede06fc4c76f00c3ec16f51f785bc3` |
| `yamnet.onnx` | 모든 기기 | 5MB | `da97f648ccf63823468114f55f81f40b06113da840b823c6574811cfbf9a4b8a` |
| `cat-pose.onnx` | 모든 기기(가중치만 16비트) | 27MB | `10c1cead724536dbd573502ed0b636b7ce56744199cd16e44fa12154c4b245fc` |

TFLite 모델은 tf2onnx로 ONNX 형식으로 바꿨고, 바꾸기 전후 출력이 같은지 확인했다.
실행기는 onnxruntime-web 1.31.1이다.
