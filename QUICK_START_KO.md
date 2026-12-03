# Pickwise — 이것만 보고 시작하기

**Windows PC + iPhone 기준임. 처음에는 예제로 확인하고, 내 사진은 그다음에 사용함.**

AI에게 설치를 맡기려면 [LLM_SETUP_KO.md](https://github.com/wonmin0644/pickwise-gallery/blob/main/LLM_SETUP_KO.md)를 첨부하고 **“이 파일대로 내 PC에 설치하고 예제 화면까지 실행해 줘”**라고 요청하면 됨.

## 1. 아래 3개 준비

| 어디서 | 누를 링크 | 할 일 |
|---|---|---|
| PC | [Node.js 공식 다운로드](https://nodejs.org/en/download) | **LTS → Windows → Installer (.msi)**를 받아 실행·설치함. 일반 Intel/AMD PC는 x64, ARM PC는 ARM64를 선택함. 이미 호환되는 Node.js가 설치되어 있으면 건너뜀 |
| iPhone | [Expo Go 설치](https://apps.apple.com/kr/app/expo-go/id982107779) | 설치 후 Expo 계정으로 로그인함. 계정이 없으면 본인이 생성함 |
| PC | [Pickwise ZIP 받기](https://github.com/wonmin0644/pickwise-gallery/archive/refs/heads/main.zip) | **모두 압축 풀기**를 누르고, `package.json`과 `.cmd` 파일이 보이는 폴더를 엶 |

다운로드만 해서는 설치가 끝난 것이 아님. Node.js는 받은 `.msi`를 실행해야 함. PC와 iPhone은 같은 Wi-Fi에 연결함.

## 2. PC에서 더블 클릭

- **처음 한 번:** `setup-windows.cmd` → 패키지 설치가 끝나면 **iPhone과 같은 Expo 계정**으로 로그인함 → 개발 서버가 자동으로 켜짐.
- **다음부터:** `start-windows.cmd` → 개발 서버가 켜짐.
- 켜진 명령창은 사용 중 닫지 않음. 비밀번호 입력이 화면에 표시되지 않아도 정상일 수 있음. 키나 비밀번호는 AI 채팅에 보내지 않음.

## 3. iPhone에서 확인

PC 명령창의 QR을 iPhone 카메라로 읽고 Expo Go로 엶.

**예제 보관함 체험 → 예제 기준 적용해 보기 → 남길 사진 선택 → 데모에서 정리해 보기** 순서임.

유사 그룹은 **추천 한 번에 적용**으로 후보를 모을 수 있음. 사진 8장과 보관·정리 후보·확인 필요가 보이면 첫 실행 확인이 끝남. 데모에는 **API 키·개인 사진·사용료가 필요 없으며, 분류는 미리 작성한 예시**임.

직접 쓴 기준을 시험하려면 **예제 사진을 실제 AI로 분석**을 사용함. 개인 사진은 필요 없지만 API 키와 사용료가 필요함.

## 4. 내 사진 사용은 그다음

앱 **설정 → 본인 OpenAI API 키 입력 → 사진 5–10장만 선택 → 정리 기준 입력 → 분석 동의 → 결과 검토** 순서임. 삭제·보호 기준은 추가·수정·삭제하고 여러 개를 켤 수 있음. 최근 사진 보호도 끄거나 기간을 바꿀 수 있음. 중복만 API 없이 비교하려면 사진 내용 삭제 기준과 AI 보호 기준은 모두 끔.

원본 삭제는 **버려도 되는 사본**으로 취소·승인·최근 삭제된 항목 이동을 먼저 확인함. 실기기와 실제 API는 아직 별도 검증이 필요함.

## 막히면 이 표만 확인

| 보이는 문제 | 바로 할 일 |
|---|---|
| Node/npm을 찾을 수 없음 | Node.js 설치 완료 후 명령창을 닫고 `setup-windows.cmd`를 다시 엶 |
| 처음부터 파일을 찾을 수 없음 | ZIP 안에서 실행하지 않았는지, `package.json`이 있는 폴더인지 확인함 |
| Expo 계정 오류 | PC와 iPhone에 같은 계정으로 로그인함. PC는 `setup-windows.cmd`로 다시 연결 가능함 |
| QR 접속 실패 | 같은 Wi-Fi인지 확인함. 기관망에서 통신이 막히면 기존 창을 닫고 `start-tunnel-windows.cmd`로 시도함 |
| SDK 호환 오류 | Expo Go를 업데이트함. 이 앱은 SDK 58용임. 임의로 SDK를 바꾸지 말고 오류 문구를 전달함 |
| 다른 오류 | 아래 문장을 AI에 보내고, 키를 가린 오류 문구를 함께 제공함 |

> Pickwise 설치 중 **[마지막으로 성공한 단계]**까지 진행했음. 지금 오류는 **[문구]**임. LLM_SETUP_KO.md 기준으로 다음 조치 하나만 안내해 줘.

**권한 3원칙:** 본인 PC의 과제 QR만 열기 / 사진은 시험할 것만 허용하기 / 연락처 권한은 허용하지 않기. 실제 AI 분석에 동의한 사진 축소본은 OpenAI로 전송되며 API 비용이 발생함.

[자세한 설명·보안 안내](https://github.com/wonmin0644/pickwise-gallery/blob/main/docs/START_HERE.md) · [발표 대본](https://github.com/wonmin0644/pickwise-gallery/blob/main/docs/PRESENTATION_SCRIPT.md)

