# 한땅한땅 안드로이드 앱

한땅한땅 주소를 여는 껍데기입니다. 앱 내용은 웹에서 오므로 웹만 배포하면 바뀝니다.
새 APK가 필요한 때: 아이콘, 이름, 주소, 알림, 안드로이드 규칙이 바뀔 때.

1. `app/build.gradle`의 `versionCode`를 1 올림
2. `ANDROID_HOME=<SDK> gradle assembleRelease`
3. `zipalign -P 16 4` 뒤 `apksigner sign --ks handdang.jks` (같은 서명 열쇠여야 덮어 설치됨)

서명 열쇠와 비밀번호는 이 공개 저장소에 넣지 않습니다.
주소창을 숨기는 확인 파일: `https://ehdwn0120.github.io/.well-known/assetlinks.json` (저장소 `ehdwn0120.github.io`)

## 가족에게 나눠 주기
설치 화면은 `public/install.html`, 파일은 `public/handdang.apk`. APK를 새로 만들면 이 파일만 바꿔 넣는다. 열쇠는 비공개 저장소 handdang-key에 있다.
