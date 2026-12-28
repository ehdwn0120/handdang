package com.handdang.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** 팀원 알림을 받아서 보여 줌. 누르면 그 기록이 열림 (보내는 쪽은 서버 함수 push) */
public class Push extends FirebaseMessagingService {
    static final String CHANNEL = "trips";

    static boolean allowed(Context c) { return NotificationManagerCompat.from(c).areNotificationsEnabled(); }

    /** 폰 설정의 알림 목록에 보이는 이름 */
    static void channel(Context c) {
        c.getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "새 기록 알림", NotificationManager.IMPORTANCE_DEFAULT));
    }

    @Override
    @SuppressLint("MissingPermission") // allowed 에서 확인
    public void onMessageReceived(RemoteMessage msg) {
        Map<String, String> m = msg.getData();
        String title = m.get("title"), body = m.get("body"), tag = m.get("tag"), url = m.get("url");
        if (title == null || !allowed(this)) return;
        channel(this);
        Intent i = new Intent(this, MainActivity.class).setAction(Intent.ACTION_VIEW).setData(Uri.parse(MainActivity.HOME + (url == null ? "" : url)));
        PendingIntent open = PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); // 주소가 다르면 서로 다른 것으로 침
        NotificationManagerCompat.from(this).notify(tag, 1, new NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.paw).setColor(0xFF0F7A62)
            .setContentTitle(title).setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body)).setContentIntent(open).setAutoCancel(true).build());
    }
}
