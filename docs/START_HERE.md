# Pickwise 1.2 — 상세 안내

짧은 실행 순서는 [QUICK_START_KO.md](../QUICK_START_KO.md), AI에게 맡기는 지시는 [LLM_SETUP_KO.md](../LLM_SETUP_KO.md), 기존 설치 교체는 [UPDATE_1_2.md](UPDATE_1_2.md)를 참고함.

## 실행과 계정의 구분

- **Expo 계정:** PC 개발 서버의 QR로 iPhone에서 앱을 실행하기 위해 사용함.
- **ChatGPT 계정:** PC의 공식 `auth.openai.com` 화면에서 로그인하고 포함 사용량을 연결하기 위해 사용함.
- **8자리 코드:** iPhone을 현재 실행 중인 내 PC에 연결하는 일회용 코드임. ChatGPT 비밀번호·인증 토큰이 아님.

처음에는 setup-windows.cmd, 다음에는 start-windows.cmd를 실행함. PC와 iPhone은 신뢰할 수 있는 같은 사설 Wi-Fi를 사용함. PC 페이지가 닫히면 `http://127.0.0.1:8787`을 PC에서 다시 엶. PC를 재실행하면 iPhone도 새 코드로 연결함. 코드는 10분·1회용이며 5회 실패 후 PC에서 새로 발급해야 함.

## 추가 결제 설정

PC 페이지에서 ChatGPT 사용량 설정을 열고 앱의 추가 크레딧 사용을 끔. 확인란은 사용자의 확인 표시이며 서버가 실제 설정을 읽는 것은 아님. 포함 사용량은 ChatGPT 및 다른 연결 앱과 공유함. 한도 오류는 분석을 중단하며 유료 API 키 경로로 재시도하지 않음. 계정·지역·모델 제한은 로그인 후 실제 응답에서 확인함. 한도 회복 시각을 앱이 임의로 추정하지 않음.

API 키 입력·API 선불 충전은 필요하지 않음. 1.0–1.1의 API 키 안내는 현재 버전에 적용하지 않음. 기존에 API 계정에서 설정한 자동 충전이나 결제는 Pickwise를 바꾼 것만으로 취소되지 않으므로 별도로 관리함.

## 사진 정리

1. 예제 8장으로 고정 분류와 유사 그룹 비교를 확인함.
2. PC 연결 후 ‘예제 사진을 실제 AI로 분석’으로 사용자 기준을 시험함. 이 버튼은 실제 Plus 사용량을 소비함.
3. 본인 사진은 5–10장으로 시작함. 내용 삭제 기준은 하나라도 맞으면 후보이며 보호 기준이 우선함.
4. 최근 사진 보호는 N일 이내를 제외하는 옵션임. 끄기·기간 입력이 가능하며 기간이 지났다고 자동 삭제하지 않음.
5. 유사 그룹은 최고 해상도 사진·보호 사진·직접 보관한 사진을 남기도록 추천하거나 직접 여러 장을 남김.
6. 후보 목록을 검토한 뒤 앱 확인창과 iOS 확인창에서 원본 삭제를 승인함. 최근 삭제된 항목 이동·복구를 사본으로 확인함.

## 사진과 인증 정보

사진 불러오기만으로 OpenAI에 전송하지 않음. 동의 후 축소 JPEG와 촬영일·크기를 iPhone → PC → OpenAI로 최대 4장씩 보냄. PC는 메모리에서 처리하고 사진 파일을 저장하지 않음. 즐겨찾기·수동 보호는 AI 전송에서 제외하지만 내용 보호는 AI 판단에 의존함. 문서·인물 오분류 가능성이 있으므로 중요한 사진은 수동 보호함.

OpenAI 인증 정보는 Windows의 `%LOCALAPPDATA%\Pickwise\accounts.dpapi`에 DPAPI CurrentUser로 암호화함. 같은 Windows 사용자만 복호화할 수 있도록 함. Windows 외 개발 환경은 사용자 전용 권한의 파일을 사용함. 인증 정보는 소스·ZIP·로그·분석 보고서에 넣지 않음. iPhone에는 임시 PC 세션만 SecureStore에 저장함. 웹 체험은 연결 정보를 저장하지 않음.

로그아웃은 PC 페이지에서 수행함. 원격 토큰 해제를 확인하지 못하면 이를 알리고 로컬 정보를 지우며 ChatGPT 설정의 연결 해제를 안내함. 앱 폴더 삭제가 PC 사용자 인증 저장소까지 지우는 것은 아님.

PC–iPhone 구간은 개발용 로컬 HTTP임. 공용 Wi-Fi·포트 포워딩·공개 터널로 중계 서버를 노출하지 않음. 코드·QR·로그인 화면·개인 사진을 타인에게 공유하지 않음. Expo Go 자체의 보안 감사나 무위험을 보장하는 구현은 아님.

## 연결 오류

| 상황 | 확인 |
|---|---|
| PC 페이지 접속 불가 | PC 실행 창 유지 여부, 포트 8787 충돌 확인. 이전 앱 창을 닫고 다시 실행함 |
| PC 주소 자동 감지 오류 | `ipconfig`로 PC의 사설 Wi-Fi IPv4를 확인함. 명령창에서 `set PICKWISE_LAN_IP=실제주소` 후 `start-windows.cmd`를 실행할 수 있음 |
| Node.js 방화벽 창 | 신뢰할 수 있는 사설 네트워크에 한해 허용함. 방화벽 전체를 끄지 않음 |
| PC 주소 자동 입력 실패 | PC 창의 iPhone PC address를 앱 설정에 입력함. iPhone에서 127.0.0.1을 입력하지 않음 |
| Expo QR 실패 | Expo Go 업데이트·같은 Expo 계정·같은 Wi-Fi 확인. 터널은 개발 화면만 우회하며 ChatGPT 중계는 여전히 같은 Wi-Fi가 필요함 |
| 로그인 실패·취소 | PC 시작 페이지로 돌아가 다시 로그인함. 반복 실패하면 HTTP 상태·요청 ID만 공유하고 토큰·주소 전체는 가림 |
| 계정·지역·사진 형식 미지원 | 앱의 실제 오류를 확인함. API 결제·임의 인증 엔드포인트로 우회하지 않음 |
| 최근 사진이 전부 보관됨 | 최근 사진 보호 기간과 즐겨찾기·인물·문서 보호 기준을 확인함 |

## 공식 구현 근거

- 공개 오픈소스 앱의 요금제 연결: https://developers.openai.com/siwc/token-sharing-open-source
- OAuth 등록·인증: https://developers.openai.com/siwc/token-sharing-open-source/sign-in
- 모델·스트리밍: https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
- 이미지 입력 및 필드 제한: https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
- 한도·연결 오류: https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery
- 사용량·추가 크레딧 설정: https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites

실제 계정 로그인, Windows DPAPI, iPhone 사진 분석·삭제 검증은 [VALIDATION.md](VALIDATION.md)에 별도로 기록함. 이 기술 구현은 노트북 범위 밖의 확장임.
