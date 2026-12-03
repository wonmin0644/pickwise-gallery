# Pickwise 1.2 — 이것만 보고 시작하기

Windows PC + iPhone용임. **API 키·API 충전 없이 ChatGPT Plus 포함 사용량으로 연결함.** 실제 연결 가능 여부는 계정에서 확인해야 함.

## 처음 준비

| 어디서 | 준비할 것 |
|---|---|
| PC | [Node.js LTS](https://nodejs.org/en/download) 설치. 이미 설치했다면 재설치하지 않음 |
| iPhone | [Expo Go](https://apps.apple.com/kr/app/expo-go/id982107779) 설치 및 Expo 로그인 |
| PC | [전체 최신 ZIP](https://github.com/wonmin0644/pickwise-gallery/archive/refs/heads/main.zip)을 **모두 압축 풀기** |

기존 폴더를 지우고 새 전체 ZIP 폴더로 시작해도 됨. `package.json`, `setup-windows.cmd`가 있는 폴더에서 실행함.

## 실행 순서

1. 처음에는 **setup-windows.cmd**를 실행함. 패키지 설치·Expo 로그인 후 서버가 켜짐. 다음부터는 **start-windows.cmd**만 실행함.
2. 자동으로 열린 **PC의 Pickwise 페이지**에서 **ChatGPT 사용량 설정 열기**를 누름. 앱의 **추가 크레딧 사용을 끔**. 허용 여부는 ChatGPT에서 직접 관리하며 Pickwise가 자동 확인하는 것은 아님.
3. PC 페이지에서 해당 확인란을 체크하고 **Continue with ChatGPT**로 로그인함. 공식 `auth.openai.com`에서 요금제 사용 권한을 승인함. 카드·API 키는 입력하지 않음.
4. PC 명령창의 **Expo QR**을 iPhone 카메라로 읽고 Expo Go로 엶.
5. iPhone 앱 **설정 → PC 페이지의 8자리 연결 코드 → PC 연결하기**를 누름. 연결 상태와 모델을 확인함.
6. **예제 보관함 체험 → 예제 사진을 실제 AI로 분석**으로 먼저 시험함. 이후 본인 사진 5–10장으로 진행함.

**PC와 iPhone은 신뢰할 수 있는 같은 Wi-Fi에 있어야 함.** PC 실행 창을 닫으면 연결이 끊김. 매번 PC를 실행하면 새 8자리 코드로 연결함. 코드가 만료되면 PC 페이지의 ‘연결 코드 새로 발급’을 누름.

## 두 가지 예제

- **예제 기준 적용해 보기 · 무료:** 고정 분류임. ChatGPT 사용량을 소비하지 않음.
- **예제 사진을 실제 AI로 분석:** 개인 사진 없이 합성 예제를 실제 모델로 분석함. Plus 포함 사용량을 소비함.

## 내 사진 정리

사진 선택 → 삭제·보호 기준 설정 → 전송 동의 → 자동 후보 검토 → 유사 그룹 추천 → 후보 일괄 삭제 요청 순서임.

‘최근 30일 보호’는 최근 30일 사진을 후보에서 제외한다는 뜻임. 시험 사진이 모두 최근 사진이면 끄거나 기간을 줄여 시험함. 기간이 지났다는 이유만으로 삭제하지 않음. 중요한 사진은 수동 보호함. 원본 삭제는 버려도 되는 사본으로 취소·승인·최근 삭제된 항목 이동을 먼저 확인함.

## 막히면

| 문제 | 조치 |
|---|---|
| PC 페이지를 닫았음 | 명령창에 표시된 `http://127.0.0.1:8787`을 PC 브라우저에서 다시 엶 |
| 연결 코드 오류·만료 | PC 페이지에서 새 코드를 발급해 입력함 |
| PC 주소가 비어 있거나 틀림 | 명령창의 `iPhone PC address`를 앱 설정에 입력함 |
| iPhone에서 PC 연결 실패 | 같은 Wi-Fi·PC 창 실행 여부·Windows 사설 네트워크의 Node.js 방화벽 허용·Expo Go 로컬 네트워크 권한 확인 |
| QR 접속만 실패 | 기존 창을 닫고 `start-tunnel-windows.cmd`를 시도함. **Plus 연결은 여전히 같은 Wi-Fi가 필요함** |
| ChatGPT 한도 오류 | [ChatGPT 사용량](https://chatgpt.com/settings/usage) 확인 후 한도 회복을 기다림. 유료 API로 전환하지 않음 |
| 계정·지역·모델 미지원 | 재시도를 반복하거나 결제하지 말고, 표시된 오류 문구를 전달함 |

사진 축소본은 내 PC를 거쳐 OpenAI로 전송됨. PC–iPhone 통신은 개발용 로컬 HTTP이므로 공용 Wi-Fi에서 사용하지 않음. 본인 PC의 QR만 열고 불필요한 연락처 권한은 허용하지 않음. 로그인·연결 코드·개인 사진이 보이는 화면은 공개하지 않음.

[AI에게 설치 맡기는 MD](LLM_SETUP_KO.md) · [상세 안내](docs/START_HERE.md) · [발표 대본](docs/PRESENTATION_SCRIPT.md)
