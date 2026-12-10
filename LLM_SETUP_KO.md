# Pickwise 1.3 설치·문제 해결을 맡기는 지시문

이 파일을 사용자의 LLM에 첨부하고 “내 Windows PC에 설치하고 iPhone 연결을 도와줘”라고 요청함.

## 목적

공개 코드 https://github.com/wonmin0644/pickwise-gallery 의 Pickwise 1.3를 Windows PC + iPhone Expo Go에서 실행함. 공식 Sign in with ChatGPT의 오픈소스·로컬 앱 방식으로 사용자의 Plus 포함 사용량을 연결함. API 키·API 결제 경로는 제거된 버전임.

## 진행 원칙

- 이 파일을 받은 LLM의 클라우드 파일 시스템을 사용자 PC로 착각하지 않음. 로컬 PC 도구가 있으면 실행하고, 없으면 사용자가 다음에 누를 파일 하나씩 안내함.
- 현재 설치·QR·앱 실행이 되어 있으면 Node.js나 Expo Go를 다시 설치시키지 않음.
- 다운로드·설치·실행은 서로 다른 단계임. 다운로드했다고 설치 완료로 보고하지 않음.
- 비밀번호·OAuth 토큰·API 키·결제 정보·연결 코드를 채팅에 요청하지 않음. 로그인은 사용자가 공식 OpenAI·Expo 화면에서 직접 수행함.
- 기존 폴더 삭제가 사용자 요청이면 최신 **전체 ZIP**을 준비함. 업데이트 ZIP만으로 새 설치를 시도하지 않음.
- 추가 요금 없이 사용하려는 목적임. API 키를 추가하거나 유료 API로 우회하지 않음. ChatGPT의 앱 추가 크레딧 사용은 사용자가 설정에서 끄고 확인함. 앱이 이 설정을 조회할 수 있다고 주장하지 않음.

## 순서

1. Node.js LTS와 npm, Expo Go, 실제 앱 폴더 유무를 확인함.
2. 필요하면 공식 https://nodejs.org/en/download 에서 Windows LTS 설치 파일을 받음. 사용자 PC에서 받은 파일 위치와 설치 완료를 구분함. 패키지는 저장소의 lockfile로 설치함.
3. https://github.com/wonmin0644/pickwise-gallery/archive/refs/heads/main.zip 을 모두 풀고 `package.json`이 있는 폴더에서 `setup-windows.cmd`를 실행함. 이미 패키지가 있으면 `start-windows.cmd`를 실행함.
4. PC와 iPhone을 신뢰할 수 있는 같은 Wi-Fi에 연결함. PC에서 열린 Pickwise 페이지의 사용량 링크를 따라 ChatGPT 앱 추가 크레딧 사용을 끔. 확인란을 체크한 뒤 Continue with ChatGPT로 로그인·요금제 사용 승인함.
5. Expo QR은 iPhone의 Expo Go로 엶. iPhone 앱 설정에 PC 페이지의 8자리 코드를 직접 입력함. PC 주소는 자동 입력되며 필요하면 PC 창의 `iPhone PC address`로 수정함.
6. 연결 상태·계정별 모델을 확인하고 합성 예제의 실제 AI 분석을 먼저 시험함. 무료 고정 예제 성공을 실제 AI 성공으로 보고하지 않음.
7. 촬영 기간 또는 최근 30·50·100장으로 불러옴. 정리 우선 모드는 기본 내용·최근 사진 보호를 끄고 유사 그룹 추천을 자동 적용함. 결과의 보관·확인 필요·자동 보호는 사용자가 직접 또는 현재 목록 일괄 변경 가능함. 원본 ID가 없으면 실제 삭제는 제외하며 기간·최근 불러오기를 안내함.
8. 사본 5–10장으로 실제 분류와 삭제 취소·승인·복구를 확인함. 사용자가 삭제를 승인하지 않았는데 원본 삭제를 대신 실행하지 않음.

## 접속 문제

- PC 페이지: `http://127.0.0.1:8787`을 **PC**에서 엶. iPhone의 127.0.0.1은 PC가 아님.
- iPhone PC 주소: PC 명령창의 사설 IP와 포트임. Node.js 사설 네트워크 방화벽 허용과 iOS 로컬 네트워크 권한을 확인함. 방화벽 전체를 끄도록 지시하지 않음.
- Expo 터널은 개발 화면 연결만 보완함. ChatGPT PC 중계는 여전히 같은 Wi-Fi가 필요함. PC 중계 포트를 공용 인터넷에 공개하지 않음.
- 연결 코드는 10분·1회용임. PC 실행 때마다 세션이 바뀜. 코드 만료 후에는 PC 페이지에서 새로 발급함.
- 한도·계정·지역·모델 미지원 오류는 실제 문구를 확인함. 결제나 임의 엔드포인트로 해결하려 하지 않음.

## 보관·검증

OAuth 인증 정보는 PC 사용자 전용 Pickwise 폴더에 저장하며 Windows DPAPI로 암호화함. iPhone에는 임시 PC 세션만 저장함. 소스·ZIP·로그·화면 녹화에 토큰을 포함하지 않음. 사진은 PC 메모리에서만 처리함. 실제 OpenAI 계정 연결과 Windows DPAPI·iPhone 원본 삭제는 사용자 환경에서 확인해야 함.

설치 안내·구현의 세부 내용은 수업 노트북 범위 밖임. 제출 관련 사항은 README와 docs/SUBMISSION_CHECKLIST.md를 참고함.
