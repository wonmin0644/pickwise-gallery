# 구현 설명

## 책임 분리

| 부분 | 파일 | 역할 |
|---|---|---|
| UI | src/app/ | 시작, 검토, 설정 화면과 Expo Router |
| 실행 상태 | src/state/Gallery.tsx | 입력·분석·중단·검토·삭제 흐름 조정 |
| 순수 규칙 | src/lib/core.ts | 응답 검증, 보호 규칙, 유사 그룹, 삭제 ID 검증 |
| AI 어댑터 | src/lib/llm.ts | Responses API, JSON Schema, 제한 시간, 오류 처리 |
| iOS 사진 연결 | src/lib/media.native.ts | 권한, 원본 정보, 축소본, SecureStore, 삭제 요청 |
| 웹 평가 어댑터 | src/lib/media.ts | 파일 선택·캔버스 처리·보고서, 원본 삭제 차단 |
| 데모 | src/lib/demo.ts | 합성 입력과 내장 분류. 실제 API와 명확히 구분 |

## 판단과 실행

LLM에는 사진 ID·축소본·촬영일·크기와 사용자 요청을 전달함. 출력은 ID, 유형, 제안, 이유의 JSON이며 임의 함수 호출·파일 경로·삭제 명령을 허용하지 않음. 사진 속 텍스트는 데이터로 취급하고 명령으로 따르지 않도록 지시함. 서버 응답의 ID·유형·선택값은 다시 검증함.

즐겨찾기와 수동 보호를 우선 적용함. 영수증·연구·문서 및 인물 보호는 분류된 유형에 적용함. 일회성·오래된 캡처 프리셋의 자동 후보는 쇼핑·주차·일정 유형과 보관 기간 조건을 모두 통과해야 함. 촬영일이 없거나 모델 결과가 누락되면 확인 필요임. 사용자 선택은 자동 추천을 수정할 수 있음.

AI는 삭제 권한을 갖지 않음. UI 확인 뒤 사진 어댑터가 원본 ID와 보호 상태를 다시 확인하고 PhotoKit 기반 삭제를 요청함. 원본 ID가 없는 가져온 파일에 대해 이름이나 사진 유사도로 원본을 추측하지 않음.

## 유사 그룹

동일 파일은 기기에서 원본 해시로 비교함. 네이티브는 File.md5, 웹은 WebCrypto SHA-256을 사용하며 플랫폼 간 결과를 공유하지 않음. 해시는 파일 동일성을 위한 것이며 보안 인증 용도가 아님.

유사 후보는 9×8 RGB 축소 격자에서 평탄한 영역의 3단계 이하 밝기 잡음을 무시하는 64비트 dHash, 평균 RGB, 공간 RGB 차이, 종횡비로 비교함. 현재 경험적 문턱은 해밍 거리 10 이하, 평균 RGB 거리 32 미만, 공간 RGB RMS 10 미만, 종횡비 로그 차이 0.08 미만임. 이는 정량 성능 평가로 최적화한 임계값이 아니며 색조·노출·구도가 달라지면 놓칠 수 있음. 문서 내용이 다른데 레이아웃이 유사하면 잘못 묶일 수도 있음. 그룹은 확정 중복이 아니라 사용자 비교 대상임.

완전 연결 방식으로 그룹의 모든 사진 쌍이 비교 조건을 만족해야 하므로 A와 B, B와 C만 유사하다는 이유로 A와 C를 합치지 않음. 입력 순서에 따른 그룹 차이는 가능함. 100장 제한에서는 O(n²) 비교를 허용함. 수만 장 보관함을 대상으로 한 검색 인덱스가 아님.

## 데이터와 비용

한 번에 최대 100장, API 요청당 최대 4장, 최대 폭 768px JPEG, detail low로 입력을 제한함. 이미지의 세로 길이는 비율에 따름. 작은 글자를 읽는 성능은 낮아질 수 있음. API 요청에 store:false를 지정하되 외부 서비스의 데이터 보관 정책 전체를 대체하지는 않음.

API 사용료는 모델·이미지·출력 길이와 당시 가격에 따라 달라짐. 고정 원화 금액이나 전체 보관함 비용은 추정하지 않음. API 계정에서 소액 한도를 설정하고 5–10장으로 먼저 확인함. 앱의 API 요청 수는 호출 시도 횟수이며 성공 수나 결제 금액이 아님.

API 키는 본인 기기에서 OpenAI 공식 HTTPS API 인증에 사용함. 개인용 클라이언트 직접 연결 구조임. 공용 앱·다중 사용자 운영에는 별도 서버 인증과 사용 한도 관리가 필요함. 기본은 메모리, 선택 시 SecureStore이며 사진·결과의 영구 데이터베이스는 구현하지 않음.

## 공식 문서 및 수업 범위

- Expo SDK 58 MediaLibrary: https://docs.expo.dev/versions/v58.0.0/sdk/media-library/
- SDK 58의 기존 함수형 API는 `expo-media-library/legacy`에서 명시적으로 사용함. main 모듈의 폐기된 함수를 호출하지 않음.
- ImageManipulator: https://docs.expo.dev/versions/v58.0.0/sdk/imagemanipulator/
- Windows 포함 개발 준비: https://docs.expo.dev/tutorial/introduction/
- OpenAI 이미지 입력: https://developers.openai.com/api/docs/guides/images-vision
- OpenAI 구조화 출력: https://developers.openai.com/api/docs/guides/structured-outputs
- 코드 제출 기준: `Submission_Examples.ipynb` §2.1–2.5, §4.

모바일 구현과 이미지 지문 알고리즘은 노트북 범위 밖의 확장임. 코딩 에이전트를 이용해 반복 작업용 소프트웨어를 만드는 수업 방향에 연결함. 예제 코드가 실제 자료의 필요 여부를 판단할 수 있다는 증거는 아님.

기본 모델 사양: https://developers.openai.com/api/docs/models/gpt-5.6-luna — 이미지 입력과 구조화 출력을 지원함. 계정별 접근 권한은 별도 확인이 필요함. 기본 모델에서는 추론 effort none을 지정해 짧은 구조화 출력에 출력 한도를 사용함.
