package io.github.ehdwn0120.handdang;

import android.content.pm.PackageManager;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.SessionStore;
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore;
import com.google.androidbrowserhelper.trusted.TwaLauncher;

/** 크롬이 있으면 크롬으로 엶. 기본 브라우저가 삼성 브라우저면 알림이 한땅한땅이 아니라 삼성 브라우저 이름으로 떠서 */
public class Launcher extends LauncherActivity {
    private static final String CHROME = "com.android.chrome";

    @Override
    protected TwaLauncher createTwaLauncher() {
        try {
            if (getPackageManager().getApplicationInfo(CHROME, 0).enabled)
                return new TwaLauncher(this, CHROME, SessionStore.makeSessionId(getTaskId()), new SharedPreferencesTokenStore(this));
        } catch (PackageManager.NameNotFoundException e) { /* 크롬이 없음 → 폰의 다른 브라우저로 */ }
        return super.createTwaLauncher();
    }
}
