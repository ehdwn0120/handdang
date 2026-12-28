package com.handdang.app;

import android.app.DownloadManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.URLUtil;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {
    private Video video;

    @Override
    public void onCreate(Bundle state) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(Phone.class);
        super.onCreate(state);
        EdgeToEdge.enable(this);
        if (bridge == null) return; // 폰에 웹 화면 부품이 없음
        WebView web = bridge.getWebView();
        web.setWebChromeClient(video = new Video(bridge));
        // 안내 PDF 같은 파일은 폰의 다운로드 폴더로
        web.setDownloadListener((url, agent, disposition, type, size) -> {
            if (!url.startsWith("https://")) return;
            String name = URLUtil.guessFileName(url, disposition, type);
            var ask = new DownloadManager.Request(Uri.parse(url)).setMimeType(type).setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ask.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            else ask.setDestinationInExternalFilesDir(this, null, name); // 안드로이드 9까지 공용 폴더는 따로 허락이 필요함
            getSystemService(DownloadManager.class).enqueue(ask);
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                android.util.Log.w("handdang", "back full=" + (video.shown != null) + " can=" + web.canGoBack() + " n=" + web.copyBackForwardList().getCurrentIndex() + "/" + web.copyBackForwardList().getSize() + " " + web.getUrl());
                if (video.shown != null) video.onHideCustomView();
                else if (web.canGoBack()) web.goBack();
                else moveTaskToBack(true);
            }
        });
    }

    /** 카톡에서 초대 주소를 눌러 들어왔을 때. 최근 앱 목록에서 다시 열 때는 하던 화면 그대로 */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri u = intent.getData();
        if (bridge == null || u == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        if (u.toString().startsWith(bridge.getAppUrl())) bridge.getWebView().loadUrl(u.toString());
    }

    /** 유튜브 전체 화면 */
    private class Video extends BridgeWebChromeClient {
        View shown;
        private CustomViewCallback done;

        Video(Bridge bridge) { super(bridge); }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (shown != null) { callback.onCustomViewHidden(); return; }
            shown = view;
            done = callback;
            view.setBackgroundColor(0xFF000000);
            ((ViewGroup) getWindow().getDecorView()).addView(view, new ViewGroup.LayoutParams(-1, -1));
            bars(false);
        }

        @Override
        public void onHideCustomView() {
            if (shown == null) return;
            ((ViewGroup) getWindow().getDecorView()).removeView(shown);
            shown = null;
            done.onCustomViewHidden();
            bars(true);
        }

        private void bars(boolean on) {
            var c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (on) c.show(WindowInsetsCompat.Type.systemBars()); else c.hide(WindowInsetsCompat.Type.systemBars());
        }
    }
}
