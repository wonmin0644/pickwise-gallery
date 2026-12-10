# Pickwise 1.4 구조

## 사진 처리

Expo Router의 시작·검토·기준 상담·설정 화면이 Gallery 상태를 공유함. core.ts가 규칙 정규화, 보호 우선, 응답 ID 검증, 이미지 지문·완전 연결 유사 그룹, 삭제 후보 선별을 담당함. media.native.ts가 iPhone 보관함 ID·즐겨찾기·Live Photo를 확인하고 원본 삭제를 요청함. 웹 어댑터에는 iPhone 원본 삭제 기능이 없음.

내용 삭제 기준은 OR임. schemaVersion 3에 정리 강도 cleanup/balanced/conservative를 저장함. cleanup은 최근·기본 내용 보호를 기본 해제하고 조건에 맞은 보류 결과를 후보로 취급하며 유사 그룹 추천을 자동 적용함. 명시적으로 켠 보호와 분석 실패는 자동 처리에서 보호함. 사용자의 manualDecision은 자동 보호·즐겨찾기·개별 보호를 덮어쓸 수 있음. overrideProtection은 manuallySet과 함께 있어야 하며 실제 삭제 시 같은 결정 정보를 전달함. 미확인 원본 ID는 끝까지 실제 삭제에서 제외함.

최근순·기간 선택은 PhotoSource.tsx에서 설정하며 Gallery에 유지함. native query는 createdAfter=startMs-1, createdBefore=종료일 다음 날 0시를 사용하고 현지 날짜 구간을 다시 확인함. 범위마다 최신 최대 100장과 hasNextPage 안내를 제공함. v2 보호 설정은 최초 v3 로드에서만 정리 우선으로 이관하며 사용자 문장과 사용자 보호 기준을 유지함.

Live Photo는 정지 사진 입력으로 분석하고 원본 asset 단위로 삭제함. 삭제 직전 사진인지·즐겨찾기 변경 여부를 확인하며, 즐겨찾기도 사용자가 직접 후보로 지정한 경우에는 허용함. 실제 삭제는 마지막 앱 확인과 iOS 확인을 거침. 최근 삭제된 항목을 자동으로 영구 삭제하지 않음.

## Plus 연결

- scripts/start.ts: PC 중계 서버와 Expo 개발 서버를 함께 실행하고 PC 시작 페이지를 엶. 사설 IP를 Expo의 공개 환경 변수로 전달함. 이 변수에는 인증 정보가 없음.
- bridge/oauth.ts: 공식 동적 OAuth 클라이언트 등록, 호스트 ID 유지, PKCE·state·nonce·ID 토큰 서명·발급자·대상·만료 검증, 계정 선택, 순차 갱신·로그아웃을 담당함.
- bridge/server.ts: loopback에서만 PC 로그인 관리 화면을 제공함. 관리 요청은 CSRF 토큰을 요구함. 사설 LAN의 iPhone은 8자리 10분·1회용 코드로 랜덤 세션을 받음. 5회 실패 후 재발급 필요함. 분석은 한 번에 하나만 진행함.
- bridge/upstream.ts: 계정별 모델 목록을 조회하고 허용 모델·최대 4장·JPEG 데이터 URI·크기·ID를 검증함. OAuth access token으로 공식 Responses API에 store:false·stream:true를 요청함. 최종 response.completed 전의 출력은 후보로 적용하지 않음.
- src/lib/llm.ts: 공통 프롬프트·JSON Schema와 iPhone → PC 요청을 담당함. API 키 필드·유료 API 전환 로직이 없음.

공식 flow에서 지원하지 않는 max_output_tokens 등은 보내지 않음. 분석 실패·한도·미지원·중단 시 자동 재시도나 다른 결제 경로로 전환하지 않음. 부분 처리된 이전 배치가 있으면 그 결과와 미분석 항목을 구분해 유지하며 원본은 자동 변경하지 않음.

## 보관과 통신

OpenAI 인증 정보는 PC 사용자 전용 저장소에 보관함. Windows는 DPAPI CurrentUser로 암호화하고, 다른 개발 환경은 디렉터리 0700·파일 0600을 사용함. 새 토큰은 원자적으로 교체함. 호스트 ID와 등록 클라이언트 매핑은 재시작·로그아웃 후에도 유지함. iPhone에는 PC 임시 세션만 SecureStore에 저장하며 OpenAI access/refresh token은 전송하지 않음.

사진 축소본과 필요한 메타데이터는 동의 후 iPhone → PC → OpenAI로 전달함. PC는 사진을 파일로 저장하지 않음. PC–iPhone은 개발용 HTTP이므로 신뢰할 수 있는 사설 LAN이 조건임. OpenAI 구간은 HTTPS임. 공용 중계 서버나 공개 포트·터널 배포를 지원하지 않음.

추가 크레딧 허용 여부는 ChatGPT 설정에서 관리함. PC 확인란은 사용자 확인이며 실제 설정을 API로 검증한 값이 아님. 매 실행 때 확인하도록 하고 확인 전 분석을 막음. API 키를 쓰지 않는다는 사실만으로 사용자가 이미 허용한 ChatGPT 크레딧 소비까지 막는다고 주장하지 않음.

## 검증과 한계

단위·통합 테스트는 합성 입력과 서명된 시험 토큰·모형 응답을 사용함. 실제 사용자 계정이나 개인 사진을 자동 시험에 넣지 않음. 검증 결과와 남은 Windows·iPhone 실험은 VALIDATION.md에 구분함. 이미지 지문 기반 유사성은 확정 중복이나 의미 기반 유사 검색이 아님. 문서·인물 보호도 오분류 가능성이 있음.

구현의 공식 근거는 START_HERE.md의 링크를 참고함. Expo·OAuth·iOS 구현은 노트북 범위 밖임.

## 1.4 진단과 기준 상담

`preparation.ts`가 필수 축소본 생성과 선택적인 원본 정보·지문 연산을 분리함. `completeAnalyses`는 모든 입력 ID에 정확히 하나의 유효 결과가 있는지 확인함. upstream은 원본 ID를 배치별 P001~P004로 바꿔 전송하고 완전한 응답 검증 뒤 복원함. 누락·중복·다른 ID는 invalid_ai_response 오류임. Gallery는 준비·전송 요청·완료·수신 수와 실패 단계를 유지하고 `AnalysisDiagnostics`에서 정상 AI 보류와 미분석을 구분함.

`coach.ts`는 대화·현재 정책·제한된 숫자 통계를 구조화된 요청으로 만듦. `/coach`는 `/analyze`와 같은 PC 세션 인증·추가 크레딧 끄기 사용자 확인·모델 목록·동시 실행 잠금·계정 변경 및 취소 처리를 사용함. 사진은 상담 입력에 자동 첨부하지 않음. OpenAI 호출은 동일 OAuth Responses 경로, store:false·stream:true이며 자동 재시도 없음.

모델은 설명·최대 3개 질문·전체 정책 변경안을 반환함. 코드가 기존 기준 ID·중복·종류·문장 길이·범위를 검증하며 새 내용 기준에만 새 ID를 부여함. 바뀌지 않은 기준은 유지하고 변경 목록·기준 전문을 표시함. 사용자가 적용할 때 정책 스냅샷이 현재 기준과 같은지 다시 확인함. 적용 시 기존 분석 결과만 지우며 사진 원본은 바꾸지 않음. 대화는 메모리, 적용 정책은 기존 기기 저장소에 저장함.

일반 결과 내보내기와 별도로 진단 내보내기는 단계별 수·오류 코드만 포함하며 사진·식별자·파일명·촬영일·대화·정책 문장·원문 오류를 제외함. 실제 모델의 상담 품질과 iPhone 이미지 처리는 모형 검사만으로 입증되지 않음.

## 1.5 정리 방식

schemaVersion3에 선택적 reviewMode를 추가함. delete_matches(기본·이전 저장 설정)는 기존 삭제 조건 일치를 요구함. keep_first는 AI가 판독 가능한 사진의 보관 조건 일치만 확인하고, 유효한 결과에 보관 조건이 없으면 정리 후보를 반환함. 보호·기간·원본 ID 검증은 그대로 적용함. 사용자에게 모드를 명시하고 적용 전까지 이전 방식을 유지함.

구조화된 사진 응답에 readable 불리언을 추가함. keep_first는 PC와 앱 양쪽에서 이 필드를 요구함. false는 AI 판독/보관 조건 판단 불가로 분리하고 자동 그룹 삭제에서도 보호함. 누락·잘못된 ID·잘못된 기준 ID는 계속 적용하지 않음. delete_matches는 이전 정상 응답의 필드 생략을 호환 처리함.

AI 상담의 전체 정책 변경안에도 reviewMode를 포함하고 차이에 정리 방식 변경을 표시함. 이전 변경안이 필드를 생략하면 기존 방식만 유지하며, keep_first만 켜진 삭제 조건이 없는 정책을 허용함. 모드 선택은 정책·결과만 변경하고 PhotoKit 삭제를 실행하지 않음.
