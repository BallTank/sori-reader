# 소리책

[서재 열기](https://balltank.github.io/sori-reader/)

한국어와 영어를 지원하는 모바일 우선 정적 전자책 리더입니다. 서버에 문서를 보내지 않고 기기에서 본문 추출, 음성 합성, MP3 인코딩을 처리합니다.

## 사용법

1. 최신 Chrome 또는 Safari에서 열고 홈 화면에 추가하세요. iOS에서는 설치한 앱의 저장 공간이 브라우저와 분리될 수 있습니다.
2. 책 추가를 눌러 파일을 선택하세요. 본문은 IndexedDB, 문장 위치와 책갈피는 localStorage에 보관합니다. 원본 파일을 별도로 보관하세요. 다른 브라우저나 기기로 동기화되지 않습니다.
3. 문장을 눌러 이동하고 재생하세요. 상단 책갈피로 현재 문장을 저장하세요. 재생을 다시 시작할 때는 마지막 문장의 처음부터 읽습니다.
4. 첫 실행은 Wi-Fi를 권장합니다. Supertonic 3는 약 400 MB, 영어 Kokoro는 약 90 MB의 모델과 추가 런타임을 받습니다. 모델은 Hugging Face, 일부 런타임 및 PDF 문자표는 CDN에서 내려받습니다. 기기 기본 음성은 운영체제 설정에 따라 온라인 처리될 수 있습니다.
5. 다운로드 아이콘으로 선택한 범위를 원래 속도의 MP3로 저장합니다. 긴 책은 여러 구간으로 나누세요. 모바일 운영체제가 화면 잠금 시 브라우저 작업을 중단할 수 있습니다.

## 호환성

- 텍스트 PDF, EPUB, TXT, DOCX, HTML, Markdown, SRT 및 DRM 없는 MOBI, AZW3, AZW를 지원합니다. 이미지 OCR, 암호 해제, 원본 레이아웃 복원은 지원하지 않습니다. 다단 PDF는 읽는 순서가 달라질 수 있습니다.
- KFX는 단일 CONT 컨테이너의 일부 문자열 레코드만 추출합니다. 원래 순서나 완전성을 보장하지 않습니다. 같은 기본 이름의 mbpV2 JSON 기록에서 kindle.lpr 위치를 읽어 글자 수로 추정하며 메모나 하이라이트는 가져오지 않습니다.
- 오디오가 끊기거나 메모리가 부족하면 설정에서 기기 기본 음성을 선택하세요. 기기 음성은 MP3 저장을 지원하지 않습니다.
- 로컬 실행은 이 디렉터리에서 `python -m http.server 8000 --bind 127.0.0.1`을 실행하고 http://127.0.0.1:8000/ 에 접속하세요. 서비스 워커 자산 변경 시 sw.js 버전을 올리세요.

## 구성 요소

[Supertonic 3](https://huggingface.co/Supertone/supertonic-3) 모델은 OpenRAIL 조건을 따릅니다. vendor/helper.js는 [공식 웹 예제](https://github.com/supertone-inc/supertonic/tree/main/web)의 ONNX import를 로컬로 바꾼 파일입니다. [Kokoro](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX)는 영어 q8 모델을 사용합니다. 음성 모델 가중치는 저장소에 포함하지 않습니다.

[의존성 고지](vendor/NOTICE.txt) · [Supertonic 예제](vendor/Supertonic-LICENSE) · [ONNX Runtime](vendor/ORT-LICENSE) · [LAME JS 소스](https://www.npmjs.com/package/@breezystack/lamejs/v/1.2.7)


## 연속 재생 및 공유

- AI 음성은 첫 묶음(최대 3문장)을 준비한 후 재생합니다. 현재 묶음을 듣는 동안 다음 최대 30문장을 미리 합성하고 하나의 MP3로 묶습니다. 각 장 끝에서는 짧게 묶고, 다음 묶음 합성이 늦어지면 완성된 부분부터 재생합니다. 기기 기본 음성은 별도로 운영체제가 처리합니다.
- Android Chrome에서 앱을 설치하면 지원되는 파일을 파일 앱의 공유 메뉴에서 소리책으로 보낼 수 있습니다. 공유 요청은 서비스 워커가 기기 안에서 처리합니다. iOS에서는 파일 선택의 최근 항목이나 글 붙여넣기를 이용하세요.
- 다른 전자책 앱의 비공개 저장소는 읽지 않습니다. 원본 또는 내보내기가 허용된 파일을 사용하세요.

## 영어 책을 한국어 EPUB으로 번역하기

1. 서재의 원본 책 옆 **⋯ → 한국어로 번역**을 누릅니다. 첫 설정은 전체 책입니다. 인식한 목차가 여러 개일 때 시작과 끝을 지정할 수 있습니다.
2. **경량**은 Mozilla의 영한 모델과 Bergamot으로 작동하며 첫 사용 시 약 43 MB를 받습니다. **PC**는 WebGPU 지원 브라우저에서 TranslateGemma 4B의 Q4 모델을 실행합니다. 약 3.1 GB 다운로드와 추가 작업 메모리가 필요합니다. 첫 실행 전 [Gemma 이용 조건](https://ai.google.dev/gemma/terms)을 확인하세요.
3. 필요한 경우 이름과 용어를 한 줄에 하나씩 Alice=앨리스 형태로 입력합니다. 기계 번역은 이름, 말투, 문맥, 긴 문장에서 오류가 생길 수 있습니다.
4. 처음 3문장이 준비되면 바로 읽기 또는 바로 듣기를 선택하세요. 번역창을 닫아도 앱 안에서 나머지 번역이 계속됩니다. 낭독이 번역을 따라잡으면 다음 문장을 기다렸다가 자동으로 이어 읽습니다. 앱 종료, 화면 잠금 또는 운영체제의 절전 정책으로 작업이 멈출 수 있습니다. 완료한 문장은 현재 브라우저에 저장됩니다. 앱을 다시 열면 서재의 재개 버튼 또는 원본의 번역 메뉴에서 이어서 번역하세요. 원본을 삭제하면 미완료 작업과 원문 비교 기능을 잃을 수 있습니다.
5. 서재에 별도 번역본이 생깁니다. 번역본 옆 **⋯**에서 한국어 EPUB 저장, 문장별 비교를 할 수 있습니다. PDF와 EPUB 모두 추출한 텍스트로 새 EPUB을 생성하므로 삽화, 표 배치, 원본 서식은 보존하지 않습니다.
6. PC에서 만든 EPUB은 휴대폰에 복사하고 책 추가로 불러오세요. 번역과 낭독은 서로 별개입니다. 한국어는 Supertonic 또는 기기 한국어 음성으로 들으세요.

본문은 번역 API로 보내지 않습니다. 모델과 실행 파일은 GitHub Pages 및 Hugging Face에서 받습니다. 저장 공간 정리 후에는 재다운로드가 필요할 수 있습니다.

[모델 및 소프트웨어 고지](vendor/mt/NOTICE.txt) · [Mozilla](https://github.com/mozilla/translations) · [TranslateGemma ONNX](https://huggingface.co/onnx-community/translategemma-text-4b-it-ONNX)
