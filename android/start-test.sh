# 가상 폰에 설치하고 켠 뒤, 멈춤 기록과 작은 화면 그림을 출력. bash start-test.sh <apk>
P=io.github.ehdwn0120.handdang
adb shell dumpsys package com.android.chrome | grep -m1 versionName
adb install -r "$1" && adb logcat -c
# 크롬 첫 인사 화면 건너뛰기
adb shell "echo '_ --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line"; adb shell am set-debug-app --persistent com.android.chrome
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n $P/com.google.androidbrowserhelper.trusted.LauncherActivity
sleep 40
adb shell dumpsys activity activities | grep -i "ResumedActivity"
adb logcat -d | grep -A25 "FATAL EXCEPTION" | head -60
adb logcat -d | grep -i "TWALauncher\|TwaLauncher\|SplashScreenStr\|$P" | tail -30
adb exec-out screencap -p > /tmp/s.png; sudo apt-get install -yq imagemagick >/dev/null 2>&1; convert /tmp/s.png -resize 300x -quality 60 /tmp/s.jpg
echo "IMG:$(base64 -w0 /tmp/s.jpg):IMG"
! adb logcat -d | grep -A2 "FATAL EXCEPTION" | grep -q "$P" || exit 1
# 크롬이 꺼진 폰에서도 멈추지 않아야 함 (위 줄이 실패하면 여기까지 안 옴)
echo "아이콘:"; adb shell cmd package resolve-activity --brief -c android.intent.category.LAUNCHER $P
adb shell am force-stop $P; adb shell pm disable-user --user 0 com.android.chrome; adb logcat -c
adb shell am start -W -n $P/com.google.androidbrowserhelper.trusted.LauncherActivity; sleep 10
echo "크롬 없이:"; adb shell dumpsys activity activities | grep -i "ResumedActivity"
! adb logcat -d | grep -A12 "FATAL EXCEPTION" | grep "$P"
