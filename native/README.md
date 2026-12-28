# 한땅한땅 스토어용 앱 (1.5부터)

화면은 웹(https://ehdwn0120.github.io/handdang/)에서 불러옵니다. 웹만 배포하면 앱도 바뀝니다.
새 파일이 필요한 때: 아이콘, 이름, 주소, 권한, `MainActivity.java`, `Phone.java`가 바뀔 때.

1. `app/build.gradle`의 `versionCode`를 1 올림
2. `npm ci` 뒤 `ANDROID_HOME=<SDK> gradle assembleRelease` (스토어용 묶음은 `bundleRelease`)
3. `zipalign -P 16 4` 뒤 `apksigner sign`. 열쇠와 비밀번호는 비공개 저장소 handdang-key에만 있음

웹에서 앱의 일(공유, 저장)을 부르는 곳은 `src/lib/native.ts` 하나.
`native/`를 바꿔 `handdang` 가지에 올리면 GitHub가 가상 폰 3대에서 `test.cjs`로 눌러 봄.
예전 껍데기는 `android/` (1.4). 1.5로 바꾸면 지움.

알림은 Firebase로 옴. 만들기 전에 `native/firebase.properties`(저장소에 안 올라감)에 네 줄을 적음:
`google_app_id`, `google_api_key`, `project_id`, `gcm_defaultSenderId` (Firebase의 google-services.json에 있는 값). 없으면 알림만 안 됨.
보내는 열쇠(서비스 계정)는 Supabase 함수 비밀값 `FCM_KEY`에만 있음.
