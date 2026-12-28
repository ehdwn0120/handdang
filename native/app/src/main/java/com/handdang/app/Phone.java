package com.handdang.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.location.Location;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** 웹 화면이 못 하는 일: 공유하기, 사진·파일 저장, 다른 앱 열기 (부르는 쪽은 웹의 src/lib/native.ts) */
@CapacitorPlugin(name = "Phone", permissions = @Permission(alias = "push", strings = Manifest.permission.POST_NOTIFICATIONS))
public class Phone extends Plugin {
    /** 글, 주소, 그림을 카톡 같은 다른 앱으로 */
    @PluginMethod
    public void share(PluginCall call) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND);
            String data = call.getString("data"), text = call.getString("text", "");
            if (data != null) {
                Uri u = temp(call.getString("name"), data);
                i.setType(call.getString("type")).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.setClipData(ClipData.newRawUri("", u));
            } else i.setType("text/plain");
            if (!text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
            getActivity().startActivity(Intent.createChooser(i, null));
            call.resolve();
        } catch (Exception e) { call.reject("공유하지 못했어요", e); }
    }

    /** 그림은 사진첩, 나머지는 다운로드 폴더에. 안드로이드 9까지는 공유 창에서 저장할 곳을 고름 */
    @PluginMethod
    public void save(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { share(call); return; }
        ContentResolver r = getContext().getContentResolver();
        Uri u = null;
        try {
            String type = call.getString("type", "");
            boolean image = type.startsWith("image/");
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, call.getString("name"));
            v.put(MediaStore.MediaColumns.MIME_TYPE, type);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, (image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS) + "/한땅한땅");
            u = r.insert(image ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            try (OutputStream o = r.openOutputStream(u)) { o.write(Base64.decode(call.getString("data"), Base64.DEFAULT)); }
            call.resolve(new com.getcapacitor.JSObject().put("saved", true));
        } catch (Exception e) {
            if (u != null) r.delete(u, null, null);
            call.reject("저장하지 못했어요", e);
        }
    }

    private Uri temp(String name, String data) throws Exception {
        File dir = new File(getContext().getCacheDir(), "share");
        dir.mkdirs();
        File f = new File(dir, new File(name).getName());
        try (OutputStream o = new FileOutputStream(f)) { o.write(Base64.decode(data, Base64.DEFAULT)); }
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".files", f);
    }

    /** 폰이 이미 알고 있는 마지막 위치 (하루 안의 것만). 허락이 없거나 모르면 빈손으로 */
    @PluginMethod
    public void place(PluginCall call) {
        LocationManager m = getContext().getSystemService(LocationManager.class);
        Location best = null;
        try {
            for (String p : m.getProviders(true)) {
                Location l = m.getLastKnownLocation(p);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            }
        } catch (SecurityException e) { /* 위치 허락이 없음 */ }
        if (best == null || System.currentTimeMillis() - best.getTime() > 86400000L) call.resolve();
        else call.resolve(new com.getcapacitor.JSObject().put("lat", best.getLatitude()).put("lng", best.getLongitude()));
    }

    /** 알림 번호표. ask 면 허락 창을 띄움 (안드로이드 13부터 있음). 허락이 없으면 빈손으로 */
    @PluginMethod
    public void push(PluginCall call) {
        if (Boolean.TRUE.equals(call.getBoolean("ask")) && Build.VERSION.SDK_INT >= 33 && getPermissionState("push") != PermissionState.GRANTED) requestPermissionForAlias("push", call, "pushAsked");
        else pushAsked(call);
    }

    @PermissionCallback
    private void pushAsked(PluginCall call) {
        if (!Push.allowed(getContext())) { call.resolve(); return; }
        Push.channel(getContext());
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener((t) -> {
                if (t.isSuccessful()) call.resolve(new com.getcapacitor.JSObject().put("token", t.getResult()));
                else call.reject("알림 서버에 닿지 못했어요. 잠시 뒤에 다시 해 주세요.", t.getException());
            });
        } catch (IllegalStateException e) { call.reject("이 앱에는 알림이 아직 준비되지 않았어요", e); }
    }

    /** 번호표를 버림. 서버에서도 지우게 버린 번호표를 돌려줌 */
    @PluginMethod
    public void pushOff(PluginCall call) {
        try {
            FirebaseMessaging f = FirebaseMessaging.getInstance();
            f.getToken().addOnCompleteListener((t) -> {
                f.deleteToken();
                call.resolve(new com.getcapacitor.JSObject().put("token", t.isSuccessful() ? t.getResult() : null));
            });
        } catch (IllegalStateException e) { call.resolve(); }
    }

    /** intent:// 주소로 네이버 지도, 카카오내비, 카톡 열기. 앱이 없으면 대신 열 주소나 스토어로 */
    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        if (!"intent".equals(url.getScheme())) return null;
        try {
            Intent i = Intent.parseUri(url.toString(), Intent.URI_INTENT_SCHEME);
            i.addCategory(Intent.CATEGORY_BROWSABLE).setComponent(null).setSelector(null); // 웹 주소가 아무 화면이나 열지 못하게
            i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            i.setClipData(null);
            String web = i.getStringExtra("browser_fallback_url"), app = i.getPackage();
            try { getActivity().startActivity(i); return true; } catch (ActivityNotFoundException | SecurityException e) { /* 앱이 없음 */ }
            Uri next = web != null && web.startsWith("https://") ? Uri.parse(web) : app != null ? Uri.parse("market://details?id=" + app) : null;
            if (next != null) getActivity().startActivity(new Intent(Intent.ACTION_VIEW, next));
        } catch (Exception e) { /* 열 수 있는 앱이 없음 */ }
        return true;
    }
}
